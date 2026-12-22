/**
 * AI Services for Krikbuzz Live:
 * 1. Ball commentary (non-blocking, grounded solely in delivery data)
 * 2. Ask the Match (verified fact-sheet + numeric hallucination guardrail)
 * 3. Chat moderation (fast safety filter + optional LLM moderation -> HTTP 422)
 * 4. Innings summary with 3 grounded highlights (G2)
 *
 * Supports Gemini, Groq, OpenRouter, or OpenAI-compatible APIs via config.
 * Automatically falls back to deterministic, 100%-grounded logic if no API key
 * is configured, if a provider times out, or if output fails numeric grounding checks.
 */

const ABUSIVE_PATTERNS = [
  /\b(fuck|fucker|fucking|motherfucker|mf|shithead|asshole|bitch|bastard|cunt|dickhead|slut|whore|rape|rapist|retard|nigger|faggot|kys)\b/i,
  /\b(mc|bc|madarchod|behenchod|bhenchod|chutiya|gaandu|gandu|harami|randi|bhosdike|bsdk|kamine|lavde|lode)\b/i,
  /\b(kill yourself|go die|i will kill you|bomb the stadium|shoot them)\b/i,
  /\b(scam link|free money click|buy crypto now|whatsapp \+?\d{7,})\b/i,
];

function extractActiveProvider(config) {
  const pref = config.llmProvider || 'auto';
  if (pref === 'gemini' && config.geminiApiKey) return 'gemini';
  if (pref === 'groq' && config.groqApiKey) return 'groq';
  if (pref === 'openrouter' && config.openRouterApiKey) return 'openrouter';
  if (pref === 'openai' && config.openaiApiKey) return 'openai';
  if (pref === 'none' || pref === 'fallback') return null;

  // auto priority
  if (config.geminiApiKey) return 'gemini';
  if (config.groqApiKey) return 'groq';
  if (config.openRouterApiKey) return 'openrouter';
  if (config.openaiApiKey) return 'openai';
  return null;
}

async function callLLM(config, { systemPrompt, userPrompt, maxTokens = 200, temperature = 0.2 }) {
  const provider = extractActiveProvider(config);
  if (!provider) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.llmTimeoutMs || 4500);

  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        config.geminiModel
      )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return typeof text === 'string' && text.trim() ? { text: text.trim(), source: `gemini:${config.geminiModel}` } : null;
    }

    let endpoint = '';
    let apiKey = '';
    let model = '';
    if (provider === 'groq') {
      endpoint = 'https://api.groq.com/openai/v1/chat/completions';
      apiKey = config.groqApiKey;
      model = config.groqModel;
    } else if (provider === 'openrouter') {
      endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      apiKey = config.openRouterApiKey;
      model = config.openRouterModel;
    } else {
      endpoint = `${config.openaiBaseUrl}/chat/completions`;
      apiKey = config.openaiApiKey;
      model = config.openaiModel;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? { text: text.trim(), source: `${provider}:${model}` } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Extracts all numeric tokens from a string or object so we can reject hallucinated LLM numbers.
 */
function collectAllowedNumbers(value, set = new Set()) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    set.add(String(value));
    set.add(String(Math.floor(value)));
    set.add(value.toFixed(2));
    set.add(value.toFixed(1));
  } else if (typeof value === 'string') {
    const matches = value.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) {
        set.add(m);
        set.add(String(Number(m)));
      }
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, set);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectAllowedNumbers(v, set);
  }
  return set;
}

export function verifyGroundedNumbers(answerText, factSheet) {
  const allowed = collectAllowedNumbers(factSheet);
  // Safe structural ordinals/constants commonly used in cricket prose (e.g. "1st innings", "2nd innings", "6 balls")
  for (const n of ['0', '1', '2', '3', '4', '6']) allowed.add(n);

  const tokens = answerText.match(/\d+(?:\.\d+)?/g) || [];
  const unknown = [];
  for (const raw of tokens) {
    const normalized = String(Number(raw));
    if (!allowed.has(raw) && !allowed.has(normalized)) {
      unknown.push(raw);
    }
  }
  return { valid: unknown.length === 0, unverifiedNumbers: unknown };
}

// =========================================================================
// 1. Ball Commentary (one crisp line, strictly from ball data)
// =========================================================================

function deterministicCommentary(ball) {
  const { batter, bowler, runsOffBat, extraType, extraRuns, totalRuns, isWicket, wicketType, fielder, label } = ball;

  if (isWicket) {
    if (wicketType === 'bowled') return `${label} WICKET! ${bowler} crashes through ${batter}'s defence and rattles the stumps!`;
    if (wicketType === 'lbw') return `${label} OUT! Plumb in front — ${bowler} traps ${batter} LBW right in front of middle.`;
    if (wicketType === 'caught') {
      return fielder
        ? `${label} GONE! ${batter} holes out off ${bowler}, safely taken by ${fielder}.`
        : `${label} CAUGHT & BOWLED! Sharp return catch by ${bowler} to dismiss ${batter}.`;
    }
    if (wicketType === 'stumped') {
      return `${label} STUMPED! ${batter} beaten by ${bowler}, ${fielder || 'the keeper'} whips off the bails.`;
    }
    if (wicketType === 'run out') {
      return `${label} RUN OUT! Direct panic between the wickets${fielder ? `, ${fielder}` : ''} sends ${ball.dismissedBatter || batter} back.`;
    }
    return `${label} WICKET! ${bowler} removes ${ball.dismissedBatter || batter}.`;
  }

  if (extraType === 'wide') {
    return `${label} Wide from ${bowler} — strays down the channel, ${extraRuns} extra run${extraRuns > 1 ? 's' : ''}.`;
  }
  if (extraType === 'noball') {
    return runsOffBat > 0
      ? `${label} NO BALL! ${bowler} oversteps and ${batter} punishes it for ${runsOffBat} off the bat (${totalRuns} total).`
      : `${label} NO BALL! ${bowler} oversteps the line — ${totalRuns} extra run, free hit coming up.`;
  }
  if (extraType === 'bye') {
    return `${label} Beats bat and keeper — ${extraRuns} bye${extraRuns > 1 ? 's' : ''} sneaked by ${batter}.`;
  }
  if (extraType === 'legbye') {
    return `${label} Deflected off the pads of ${batter} off ${bowler} for ${extraRuns} leg bye${extraRuns > 1 ? 's' : ''}.`;
  }

  if (runsOffBat === 6) return `${label} MASSIVE SIX! ${batter} launches ${bowler} cleanly over the ropes!`;
  if (runsOffBat === 4) return `${label} FOUR! Crisp timing from ${batter} off ${bowler}, racing to the boundary.`;
  if (runsOffBat === 3) return `${label} Three runs! ${batter} pierces the gap off ${bowler} and pushes hard.`;
  if (runsOffBat === 2) return `${label} Two runs taken — ${batter} works ${bowler} into space and turns briskly.`;
  if (runsOffBat === 1) return `${label} Single! ${batter} tucks ${bowler} into the gap to rotate the strike.`;
  return `${label} Dot ball — tidy delivery from ${bowler}, kept quiet by ${batter}.`;
}

export function createAIService(config) {
  return {
    providerName() {
      return extractActiveProvider(config) || 'deterministic-grounded';
    },

    /**
     * Generates a single line of commentary grounded only in ball data.
     */
    async generateBallCommentary(ball, matchContext = {}) {
      const fallback = deterministicCommentary(ball);
      if (!extractActiveProvider(config)) {
        return { text: fallback, source: 'grounded-template' };
      }

      const factPayload = {
        overBall: ball.label,
        battingTeam: ball.battingTeam,
        bowlingTeam: ball.bowlingTeam,
        batter: ball.batter,
        bowler: ball.bowler,
        runsOffBat: ball.runsOffBat,
        extraType: ball.extraType,
        extraRuns: ball.extraRuns,
        totalRuns: ball.totalRuns,
        isWicket: ball.isWicket,
        wicketType: ball.wicketType,
        dismissedBatter: ball.dismissedBatter,
        fielder: ball.fielder,
        teamScore: matchContext.scoreText || null,
      };

      const res = await callLLM(config, {
        systemPrompt:
          'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively sentence (max 22 words) describing ONLY this delivery using the provided JSON facts. Do NOT invent any shot type not implied by runs, do NOT invent crowd noise stats, speeds, distances, or player records.',
        userPrompt: JSON.stringify(factPayload),
        maxTokens: 70,
        temperature: 0.4,
      });

      if (!res) return { text: fallback, source: 'grounded-template' };
      const singleLine = res.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
      const check = verifyGroundedNumbers(singleLine, factPayload);
      if (!check.valid || singleLine.length > 220) {
        return { text: fallback, source: 'grounded-template' };
      }
      return { text: singleLine, source: res.source };
    },

    /**
     * Moderates fan chat text. Returns { allowed: boolean, reason?: string, source: string }.
     */
    async moderateChat(text) {
      const cleaned = String(text || '').trim();
      if (!cleaned) {
        return { allowed: false, reason: 'Message cannot be empty', source: 'validation' };
      }

      // Fast deterministic guardrail (runs even if LLM is down or slow)
      for (const pattern of ABUSIVE_PATTERNS) {
        if (pattern.test(cleaned)) {
          return {
            allowed: false,
            reason: 'Message blocked by AI moderation: abusive, threatening, or spam language detected.',
            source: 'safety-filter',
          };
        }
      }

      // Excessive repeated characters / screaming spam check
      if (/(.)\1{9,}/.test(cleaned)) {
        return {
          allowed: false,
          reason: 'Message blocked by AI moderation: repetitive spam detected.',
          source: 'safety-filter',
        };
      }

      // Optional LLM moderation pass for nuanced harassment/hate speech
      if (extractActiveProvider(config)) {
        const res = await callLLM(config, {
          systemPrompt:
            'You are a strict chat moderator for a live cricket fan room. Reply ONLY with valid JSON: {"allowed":true} or {"allowed":false,"reason":"short reason"}. Block slurs, hate speech, harassment, sexual content, threats of violence, doxxing, or scams. Allow normal cricket banter, cheering, and friendly criticism of play.',
          userPrompt: `Message: ${JSON.stringify(cleaned)}`,
          maxTokens: 60,
          temperature: 0,
        });
        if (res) {
          try {
            const jsonMatch = res.text.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed.allowed === false) {
                return {
                  allowed: false,
                  reason: parsed.reason || 'Message blocked by AI moderation for violating community guidelines.',
                  source: res.source,
                };
              }
              return { allowed: true, source: res.source };
            }
          } catch {
            // Fall through safely if LLM returned non-JSON
          }
        }
      }

      return { allowed: true, source: 'safety-filter' };
    },

    /**
     * Generates an authoritative fact sheet from stored match scorecard + balls.
     */
    buildFactSheet(match, scorecard, cycleBalls) {
      return {
        matchId: match.id,
        title: match.title,
        venue: match.venue,
        format: match.format,
        phase: scorecard.phase,
        resultText: scorecard.resultText,
        toss: scorecard.toss,
        currentScore: {
          battingTeam: scorecard.battingTeamName,
          battingTeamShort: scorecard.battingTeam,
          bowlingTeam: scorecard.bowlingTeamName,
          runs: scorecard.runs,
          wickets: scorecard.wickets,
          overs: scorecard.overs,
          runRate: scorecard.runRate,
          target: scorecard.target,
          requiredRuns: scorecard.requiredRuns,
          ballsRemaining: scorecard.ballsRemaining,
          requiredRunRate: scorecard.requiredRunRate,
        },
        topScorer: scorecard.topScorer,
        bestBowler: scorecard.bestBowler,
        currentBatter: scorecard.currentBatter,
        currentNonStriker: scorecard.currentNonStriker,
        currentBowler: scorecard.currentBowler,
        currentPartnership: scorecard.currentPartnership,
        innings: scorecard.innings.map((inn) => ({
          innings: inn.innings,
          battingTeam: inn.battingTeamName,
          battingTeamShort: inn.battingTeam,
          bowlingTeam: inn.bowlingTeamName,
          runs: inn.runs,
          wickets: inn.wickets,
          overs: inn.overs,
          runRate: inn.runRate,
          extras: inn.extras,
          batters: inn.batters,
          bowlers: inn.bowlers,
          fallOfWickets: inn.fallOfWickets,
          overSummaries: inn.overSummaries.map((o) => ({
            over: o.over,
            bowler: o.bowler,
            runs: o.runs,
            wickets: o.wickets,
          })),
        })),
        totalStoredBalls: cycleBalls.length,
        lastBall: scorecard.lastBall
          ? {
              label: scorecard.lastBall.label,
              batter: scorecard.lastBall.batter,
              bowler: scorecard.lastBall.bowler,
              totalRuns: scorecard.lastBall.totalRuns,
              isWicket: scorecard.lastBall.isWicket,
              wicketType: scorecard.lastBall.wicketType,
              extraType: scorecard.lastBall.extraType,
            }
          : null,
      };
    },

    /**
     * Answers "Ask the match" strictly from stored match data.
     * Never invents numbers; refuses unanswerable questions.
     */
    async askTheMatch(question, match, scorecard, cycleBalls) {
      const q = String(question || '').trim();
      if (!q) {
        return {
          answer: 'Please ask a question about the current match (for example: "What is the score?" or "Who is the top scorer?").',
          grounded: false,
          source: 'validation',
        };
      }

      const factSheet = this.buildFactSheet(match, scorecard, cycleBalls);
      const deterministic = answerDeterministically(q, factSheet);

      // If the deterministic guardrail already identifies an out-of-scope question, refuse immediately!
      if (deterministic.refused) {
        return {
          answer: deterministic.answer,
          grounded: true,
          refused: true,
          source: 'grounding-guardrail',
        };
      }

      if (!extractActiveProvider(config)) {
        return {
          answer: deterministic.answer,
          grounded: true,
          refused: false,
          source: 'grounded-engine',
        };
      }

      const res = await callLLM(config, {
        systemPrompt: [
          'You are Krikbuzz Live\'s grounded cricket analyst.',
          'Answer the user\'s question ONLY using the provided MATCH_DATA JSON.',
          'STRICT RULES:',
          '1. NEVER invent, estimate, or calculate numbers not explicitly present in MATCH_DATA.',
          '2. Do NOT answer questions about player personal life, weather, pitch history, future match outcomes, win probabilities, career stats, or other matches.',
          '3. If MATCH_DATA cannot answer the question, respond with: "I cannot answer that from the stored match data."',
          '4. Keep the answer concise (1-3 sentences).',
        ].join('\n'),
        userPrompt: `MATCH_DATA:\n${JSON.stringify(factSheet)}\n\nQUESTION: ${q}`,
        maxTokens: 160,
        temperature: 0.1,
      });

      if (!res) {
        return {
          answer: deterministic.answer,
          grounded: true,
          refused: false,
          source: 'grounded-engine',
        };
      }

      const check = verifyGroundedNumbers(res.text, factSheet);
      if (!check.valid) {
        // Guardrail caught an unverified/invented number -> fall back to exact DB answer!
        return {
          answer: deterministic.answer,
          grounded: true,
          refused: false,
          source: 'grounded-engine (llm-number-guardrail)',
          guardrailTriggered: true,
        };
      }

      return {
        answer: res.text,
        grounded: true,
        refused: /cannot answer that from the stored match data/i.test(res.text),
        source: res.source,
      };
    },

    /**
     * Generates an AI innings summary with 3 grounded highlights when an innings ends (G2).
     */
    async generateInningsSummary(match, inningsState) {
      const topBatter =
        inningsState.batters.length > 0
          ? [...inningsState.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
          : null;
      const topBowler =
        inningsState.bowlers.length > 0
          ? [...inningsState.bowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0]
          : null;
      const bigOver =
        inningsState.overSummaries.length > 0
          ? [...inningsState.overSummaries].sort((a, b) => b.runs - a.runs)[0]
          : null;

      const highlights = [
        topBatter
          ? `${topBatter.name} led the innings with ${topBatter.runs} runs off ${topBatter.balls} balls (${topBatter.fours} ${topBatter.fours === 1 ? 'four' : 'fours'}, ${topBatter.sixes} ${topBatter.sixes === 1 ? 'six' : 'sixes'}).`
          : `Total extras contributed ${inningsState.extras.total} runs.`,
        topBowler
          ? `${topBowler.name} finished as the pick of the bowlers with ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
          : `${inningsState.bowlingTeamName} bowled ${inningsState.overs} overs.`,
        bigOver
          ? `Over ${bigOver.over} was the most productive over, yielding ${bigOver.runs} runs and ${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}.`
          : `Run rate closed at ${inningsState.runRate} runs per over.`,
      ];

      const fallbackSummary = `${inningsState.battingTeamName} posted ${inningsState.runs}/${inningsState.wickets} in ${inningsState.overs} overs (RR ${inningsState.runRate}).`;

      if (!extractActiveProvider(config)) {
        return { summary: fallbackSummary, highlights, source: 'grounded-engine' };
      }

      const factSheet = {
        innings: inningsState.innings,
        battingTeam: inningsState.battingTeamName,
        bowlingTeam: inningsState.bowlingTeamName,
        runs: inningsState.runs,
        wickets: inningsState.wickets,
        overs: inningsState.overs,
        runRate: inningsState.runRate,
        extras: inningsState.extras,
        topBatter,
        topBowler,
        biggestOver: bigOver,
        fallOfWicketsCount: inningsState.fallOfWickets.length,
      };

      const res = await callLLM(config, {
        systemPrompt:
          'Write a grounded cricket innings summary using ONLY the provided JSON stats. Respond ONLY with valid JSON: {"summary":"one sentence","highlights":["point 1","point 2","point 3"]}. Never invent numbers.',
        userPrompt: JSON.stringify(factSheet),
        maxTokens: 200,
        temperature: 0.2,
      });

      if (res) {
        try {
          const jsonMatch = res.text.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            if (
              typeof parsed.summary === 'string' &&
              Array.isArray(parsed.highlights) &&
              parsed.highlights.length === 3
            ) {
              const combined = `${parsed.summary} ${parsed.highlights.join(' ')}`;
              if (verifyGroundedNumbers(combined, factSheet).valid) {
                return {
                  summary: parsed.summary.trim(),
                  highlights: parsed.highlights.map((h) => String(h).trim()),
                  source: res.source,
                };
              }
            }
          }
        } catch {
          // Fall back cleanly
        }
      }

      return { summary: fallbackSummary, highlights, source: 'grounded-engine' };
    },
  };
}

// =========================================================================
// Deterministic Grounded Q&A Engine + Out-of-Scope Refusal Guardrail
// =========================================================================

const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|temperature|humidity|forecast)\b/i,
  /\b(wife|husband|girlfriend|married|salary|net worth|age|birthday|height|instagram|twitter|personal life|childhood)\b/i,
  /\b(who will win|will .* win|predict the winner|win probability|odds|bet|betting|fantasy pick|dream11)\b/i,
  /\b(career|world cup 2011|ipl|test match|odi record|all-time|history|ranking|icc ranking|head to head|last year|yesterday)\b/i,
  /\b(recipe|code|python|javascript|politics|election|movie|song|president|prime minister|capital of)\b/i,
];

function answerDeterministically(question, factSheet) {
  const q = question.toLowerCase();

  for (const pat of OUT_OF_SCOPE_PATTERNS) {
    if (pat.test(q)) {
      return {
        refused: true,
        answer:
          'I cannot answer that from the stored match data. I only answer questions grounded in this match’s live ball-by-ball statistics (score, batters, bowlers, overs, extras, partnerships, and wickets).',
      };
    }
  }

  if (factSheet.totalStoredBalls === 0) {
    return {
      refused: true,
      answer: 'No deliveries have been bowled in the current match cycle yet, so there are no stored match statistics to report.',
    };
  }

  const cs = factSheet.currentScore;

  // Check for specific player query by name
  const allBatters = factSheet.innings.flatMap((i) => i.batters.map((b) => ({ ...b, team: i.battingTeam })));
  const allBowlers = factSheet.innings.flatMap((i) => i.bowlers.map((b) => ({ ...b, team: i.bowlingTeam })));
  const matchedBatter = allBatters.find((b) => {
    const parts = b.name.toLowerCase().split(' ');
    return q.includes(b.name.toLowerCase()) || parts.some((p) => p.length > 3 && q.includes(p));
  });
  const matchedBowler = allBowlers.find((b) => {
    const parts = b.name.toLowerCase().split(' ');
    return q.includes(b.name.toLowerCase()) || parts.some((p) => p.length > 3 && q.includes(p));
  });

  if (matchedBatter && (q.includes('how many') || q.includes('runs') || q.includes('score') || q.includes('stats') || q.includes('batting') || q.includes('did'))) {
    const status = matchedBatter.isOut ? `out (${matchedBatter.dismissal})` : 'not out';
    const foursLabel = matchedBatter.fours === 1 ? 'four' : 'fours';
    const sixesLabel = matchedBatter.sixes === 1 ? 'six' : 'sixes';
    return {
      refused: false,
      answer: `${matchedBatter.name} (${matchedBatter.team}) has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} ${foursLabel}, ${matchedBatter.sixes} ${sixesLabel}, SR ${matchedBatter.strikeRate}) and is ${status}.`,
    };
  }

  if (matchedBowler && (q.includes('wicket') || q.includes('bowl') || q.includes('economy') || q.includes('figure') || q.includes('stats'))) {
    return {
      refused: false,
      answer: `${matchedBowler.name} (${matchedBowler.team}) has bowled ${matchedBowler.overs} overs, conceding ${matchedBowler.runsConceded} runs and taking ${matchedBowler.wickets} wicket${matchedBowler.wickets === 1 ? '' : 's'} (economy ${matchedBowler.economy}).`,
    };
  }

  // Top scorer
  if (/(top|highest|leading|best).*(scorer|batter|batsman|runs)|who.*most runs|who.*leading/.test(q)) {
    const ts = factSheet.topScorer;
    if (!ts) return { refused: true, answer: 'No batting stats are stored yet.' };
    const foursLabel = ts.fours === 1 ? 'four' : 'fours';
    const sixesLabel = ts.sixes === 1 ? 'six' : 'sixes';
    return {
      refused: false,
      answer: `The top scorer so far is ${ts.name} (${ts.team}) with ${ts.runs} runs off ${ts.balls} balls (${ts.fours} ${foursLabel}, ${ts.sixes} ${sixesLabel}, SR ${ts.strikeRate}).`,
    };
  }

  // Best bowler / most wickets
  if (/(top|highest|leading|best).*(bowler|wicket)|most wickets|who.*wickets/.test(q)) {
    const bb = factSheet.bestBowler;
    if (!bb) return { refused: true, answer: 'No bowling stats are stored yet.' };
    return {
      refused: false,
      answer: `The leading wicket-taker is ${bb.name} (${bb.team}) with ${bb.wickets} wicket${bb.wickets === 1 ? '' : 's'} for ${bb.runsConceded} runs in ${bb.overs} overs (economy ${bb.economy}).`,
    };
  }

  // Sixes / fours
  if (/six|sixes|6s/.test(q)) {
    const sorted = [...allBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs);
    const totalSixes = allBatters.reduce((acc, b) => acc + b.sixes, 0);
    const top = sorted[0];
    return {
      refused: false,
      answer: top && top.sixes > 0
        ? `There have been ${totalSixes} sixes hit in this match. ${top.name} leads with ${top.sixes} six${top.sixes === 1 ? '' : 'es'}.`
        : `No sixes have been recorded in this match yet (0 sixes so far).`,
    };
  }

  if (/four|fours|4s/.test(q)) {
    const sorted = [...allBatters].sort((a, b) => b.fours - a.fours || b.runs - a.runs);
    const totalFours = allBatters.reduce((acc, b) => acc + b.fours, 0);
    const top = sorted[0];
    return {
      refused: false,
      answer: top && top.fours > 0
        ? `There have been ${totalFours} fours hit in this match. ${top.name} leads with ${top.fours} four${top.fours === 1 ? '' : 's'}.`
        : `No fours have been recorded in this match yet (0 fours so far).`,
    };
  }

  // Extras
  if (/extra|wide|no.?ball|bye/.test(q)) {
    const parts = factSheet.innings.map(
      (i) =>
        `${i.battingTeamShort}: ${i.extras.total} extras (${i.extras.wides} wd, ${i.extras.noballs} nb, ${i.extras.byes} b, ${i.extras.legbyes} lb)`
    );
    return { refused: false, answer: `Extras breakdown — ${parts.join(' | ')}.` };
  }

  // Fall of wickets
  if (/fall of wicket|fow|who got out|dismissed|wickets fallen/.test(q)) {
    const curInn = factSheet.innings[factSheet.innings.length - 1];
    if (!curInn || curInn.fallOfWickets.length === 0) {
      return { refused: false, answer: `No wickets have fallen yet in ${curInn?.battingTeam || 'this innings'}.` };
    }
    const list = curInn.fallOfWickets
      .map((w) => `${w.wicket}-${w.runs} (${w.batter}, ${w.overs} ov)`)
      .join(', ');
    return { refused: false, answer: `Fall of wickets (${curInn.battingTeam}): ${list}.` };
  }

  // Target / equation / need to win / RRR
  if (/target|need|require|chase|rrr|remaining/.test(q)) {
    if (cs.target === null) {
      return {
        refused: false,
        answer: `The 1st innings is still underway (${cs.battingTeam} ${cs.runs}/${cs.wickets} in ${cs.overs} overs), so no target has been set yet.`,
      };
    }
    if (factSheet.phase === 'completed') {
      return { refused: false, answer: `The match has finished. ${factSheet.resultText}. Target was ${cs.target}.` };
    }
    return {
      refused: false,
      answer: `${cs.battingTeam} need ${cs.requiredRuns ?? cs.target - cs.runs} runs from ${cs.ballsRemaining ?? 'remaining'} balls to reach the target of ${cs.target}${cs.requiredRunRate !== null ? ` (required rate ${cs.requiredRunRate})` : ''}.`,
    };
  }

  // Run rate
  if (/run rate|crr|economy|scoring rate/.test(q)) {
    return {
      refused: false,
      answer: `${cs.battingTeam}'s current run rate is ${cs.runRate} runs per over (${cs.runs}/${cs.wickets} in ${cs.overs} overs)${cs.requiredRunRate !== null ? `. Required run rate is ${cs.requiredRunRate}.` : '.'}`,
    };
  }

  // Partnership
  if (/partnership|batting now|on strike|crease/.test(q)) {
    const p = factSheet.currentPartnership;
    return {
      refused: false,
      answer: `Currently at the crease: ${factSheet.currentBatter} and ${factSheet.currentNonStriker}, with a partnership of ${p.runs} runs off ${p.balls} legal balls. ${factSheet.currentBowler} is bowling.`,
    };
  }

  // Last ball
  if (/last ball|previous ball|latest ball|just happened/.test(q)) {
    const lb = factSheet.lastBall;
    return {
      refused: false,
      answer: `Last ball (${lb.label}): ${lb.bowler} to ${lb.batter} — ${
        lb.isWicket ? `WICKET (${lb.wicketType})` : `${lb.totalRuns} run${lb.totalRuns === 1 ? '' : 's'}${lb.extraType ? ` (${lb.extraType})` : ''}`
      }.`,
    };
  }

  // Score / status / venue / toss / overs
  if (/score|summary|status|update|match|overs|wickets|toss|venue|where/.test(q)) {
    const base = `${factSheet.title} at ${factSheet.venue}: ${cs.battingTeam} ${cs.runs}/${cs.wickets} in ${cs.overs} overs (RR ${cs.runRate}).`;
    const extra = factSheet.resultText
      ? ` Result: ${factSheet.resultText}.`
      : cs.target !== null
      ? ` Target: ${cs.target}.`
      : '';
    return { refused: false, answer: base + extra };
  }

  // Unrecognized or unsupported question -> refuse honestly instead of guessing
  return {
    refused: true,
    answer:
      'I cannot answer that from the stored match data. Try asking about the score, run rate, top scorer, best bowler, extras, partnership, target, or fall of wickets.',
  };
}
