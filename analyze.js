export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const CLAUDE_KEY = process.env.CLAUDE_KEY;
  if (!CLAUDE_KEY) return res.status(500).json({ error: 'CLAUDE_KEY 환경변수 없음' });

  const { market, stocks, technicals, news, session, strategy } = req.body;

  const stocksText = stocks?.length
    ? stocks.map(s => `${s.symbol}: $${s.price?.toFixed(2)} (${s.pct >= 0 ? '+' : ''}${s.pct?.toFixed(2)}%)`).join(', ')
    : '없음';

  const techText = technicals?.length
    ? technicals.map(t => t.error ? `${t.symbol}: 데이터 없음` :
        `${t.symbol} ($${t.current?.toFixed(2)})\n  RSI: ${t.rsi} | MACD: ${t.macd} | 볼린저: ${t.bollinger} | 이평선: ${t.ma} | 거래량: ${t.volume}`
      ).join('\n')
    : '없음';

  const newsText = news?.length
    ? news.slice(0, 6).map((n, i) => `${i + 1}. [${n.source}] ${n.title} (${n.time})`).join('\n')
    : '없음';

  const now = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

  const prompt = `현재 시각: ${now} KST
현재 세션: ${session}
추천 전략: ${strategy}

## 📡 실시간 수집 데이터

### 미국 지수 (ETF 기준)
- SPY(S&P500): ${market?.sp500 ? `$${market.sp500.toFixed(2)} (${market.sp500_rate >= 0 ? '+' : ''}${market.sp500_rate?.toFixed(2)}%)` : '없음'}
- QQQ(나스닥): ${market?.nasdaq ? `$${market.nasdaq.toFixed(2)} (${market.nasdaq_rate >= 0 ? '+' : ''}${market.nasdaq_rate?.toFixed(2)}%)` : '없음'}
- DIA(다우): ${market?.dow ? `$${market.dow.toFixed(2)} (${market.dow_rate >= 0 ? '+' : ''}${market.dow_rate?.toFixed(2)}%)` : '없음'}
- VIX: ${market?.vix ?? '없음'}
- WTI: ${market?.wti ? `$${market.wti.toFixed(2)}` : '없음'}
- 달러/원: ${market?.usdkrw ? `${Math.round(market.usdkrw)}원` : '없음'}

### 미국 주요 종목 현재가
${stocksText}

### 실제 계산된 기술적 지표 (5분봉 기반)
${techText}

### 최신 뉴스
${newsText}

### 국내 시장
KOSPI/KOSDAQ/수급: 데이터 없음

---
위 실제 데이터를 기반으로 분석하라. 임의 수치 생성 금지.
모든 문자열 내 쌍따옴표(") 절대 금지.

출력 형식 (순수 JSON만, 마크다운 없음):
{
  "kr_market":{"kospi":"","kospi_rate":"","kosdaq":"","kosdaq_rate":"","usdkrw":"${market?.usdkrw ? Math.round(market.usdkrw) : ''}","usdkrw_change":"${market?.usdkrw_change?.toFixed(1) ?? ''}","foreign_net":0,"inst_net":0},
  "us_market":{"sp500":"${market?.sp500?.toFixed(2) ?? ''}","sp500_rate":"${market?.sp500_rate?.toFixed(2) ?? ''}","nasdaq":"${market?.nasdaq?.toFixed(2) ?? ''}","nasdaq_rate":"${market?.nasdaq_rate?.toFixed(2) ?? ''}","dow":"${market?.dow?.toFixed(2) ?? ''}","dow_rate":"${market?.dow_rate?.toFixed(2) ?? ''}","vix":"${market?.vix ?? ''}","wti":"${market?.wti?.toFixed(2) ?? ''}","wti_rate":"${market?.wti_rate?.toFixed(2) ?? ''}","bond10y":"","bond10y_change":""},
  "factors":{"foreign_kr":"—","inst_kr":"—","personal_kr":"—","program":"—","rsi":"실제값","macd":"실제값","bollinger":"실제값","ma_align":"실제값","volume_kr":"—","volume_cmp":"—","upper_stocks":"—","momentum":"실제값","vix_level":"실제값","fx_dir":"실제값","us_close":"실제값","day_env":"실제값"},
  "analysis":"실제 수치를 직접 인용하며 현재 세션(${session}) 기준 200자 이상 구체적 시장 분석. ${strategy} 전략 관점의 매매 전략 포함.",
  "news":[{"title":"제목(25자이내)","time":"시간","source":"출처","sentiment":"positive/negative/neutral","impact":"high/medium/low","market":"US"}],
  "flow":[{"name":"종목명","code":"심볼","market":"US","foreign_buy":0,"foreign_sell":0,"inst_buy":0,"inst_sell":0,"net":0}],
  "picks":[{"name":"종목명","code":"심볼","market":"US","direction":"long/short/watch","strategy_type":"타입","highlight_label":"라벨","highlight_val":"값","highlight_up":true,"entry":0,"target":0,"stoploss":0,"rr_ratio":"2.0","confidence":80,"tech":{"rsi":"실제값","macd":"실제값","ma":"실제값","volume":"실제값"},"reason":"실제 데이터 기반 40자 이상 추천 이유","tags":["태그1","태그2"]}]
}

조건:
- picks: 5개, long 3개 short 1개 watch 1개
- picks entry/target/stoploss: 실제 현재가 기반
- flow: 실제 수집된 미국 종목 6개
- news: 실제 뉴스 최대 활용, 부족하면 오늘 날짜 추정으로 채움
- analysis 반드시 200자 이상`;

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4500,
        system: '당신은 국내외 주식 단타 전문 AI입니다. 순수 JSON만 출력. 마크다운 없음. 문자열 내 쌍따옴표 절대 금지.',
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    const data = await r.json();
    if (data.error) throw new Error(data.error.message);

    const raw = data.content.map(c => c.text || '').join('');
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('JSON 파싱 실패');

    res.json(JSON.parse(m[0]));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
