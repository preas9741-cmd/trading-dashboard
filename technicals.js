export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const AV_KEY = process.env.AV_KEY;
  if (!AV_KEY) return res.status(500).json({ error: 'AV_KEY 환경변수 없음' });

  const { symbol = 'SPY', interval = '5min' } = req.query;

  async function avGet(params) {
    const url = new URL('https://www.alphavantage.co/query');
    url.searchParams.set('apikey', AV_KEY);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    const r = await fetch(url.toString());
    return r.json();
  }

  // 지표 계산 함수들
  function calcRSI(closes, period = 14) {
    if (closes.length < period + 1) return null;
    const c = [...closes].reverse();
    let gains = 0, losses = 0;
    for (let i = 1; i <= period; i++) {
      const d = c[i] - c[i - 1];
      if (d > 0) gains += d; else losses += Math.abs(d);
    }
    let avgG = gains / period, avgL = losses / period;
    for (let i = period + 1; i < c.length; i++) {
      const d = c[i] - c[i - 1];
      avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
      avgL = (avgL * (period - 1) + (d < 0 ? Math.abs(d) : 0)) / period;
    }
    return avgL === 0 ? 100 : 100 - (100 / (1 + avgG / avgL));
  }

  function calcEMA(closes, period) {
    const c = [...closes].reverse();
    if (c.length < period) return null;
    const k = 2 / (period + 1);
    let ema = c.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < c.length; i++) ema = c[i] * k + ema * (1 - k);
    return ema;
  }

  function calcMACD(closes) {
    const ema12 = calcEMA(closes, 12);
    const ema26 = calcEMA(closes, 26);
    if (!ema12 || !ema26) return null;
    return { macd: ema12 - ema26, ema12, ema26 };
  }

  function calcBollinger(closes, period = 20, mult = 2) {
    const c = [...closes].reverse().slice(0, period);
    if (c.length < period) return null;
    const mean = c.reduce((a, b) => a + b, 0) / period;
    const std = Math.sqrt(c.map(x => (x - mean) ** 2).reduce((a, b) => a + b, 0) / period);
    return { upper: mean + mult * std, middle: mean, lower: mean - mult * std };
  }

  function calcMA(closes, period) {
    const c = [...closes].reverse().slice(0, period);
    if (c.length < period) return null;
    return c.reduce((a, b) => a + b, 0) / period;
  }

  try {
    // 5분봉 수집
    const d = await avGet({ function: 'TIME_SERIES_INTRADAY', symbol, interval, outputsize: 'compact' });
    const key = `Time Series (${interval})`;
    if (!d[key]) return res.status(200).json({ error: `캔들 없음: ${symbol}`, symbol });

    const candles = Object.entries(d[key])
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([t, v]) => ({ t, o: +v['1. open'], h: +v['2. high'], l: +v['3. low'], c: +v['4. close'], v: +v['5. volume'] }));

    const closes = candles.map(c => c.c);
    const current = closes[0];

    const rsiVal   = calcRSI(closes, 14);
    const macdData = calcMACD(closes);
    const boll     = calcBollinger(closes, 20);
    const ma5      = calcMA(closes, 5);
    const ma20     = calcMA(closes, 20);
    const ma60     = calcMA(closes, 60);

    // 거래량 평균 대비
    const recentVol = candles[0].v;
    const avgVol    = candles.slice(1, 21).reduce((a, b) => a + b.v, 0) / Math.min(20, candles.length - 1);
    const volPct    = ((recentVol - avgVol) / avgVol * 100);

    // 해석
    const rsi  = rsiVal !== null ? Math.round(rsiVal) : null;
    const rsiStr = rsi !== null ? `${rsi} ${rsi > 70 ? '과매수' : rsi < 30 ? '과매도' : '중립'}` : '—';
    const macdStr = macdData ? (macdData.macd > 0 ? `강세 (${macdData.macd.toFixed(3)})` : `약세 (${macdData.macd.toFixed(3)})`) : '—';
    const bollStr = boll
      ? current > boll.upper ? '상단 돌파'
        : current > boll.middle ? '중상단'
        : current > boll.lower ? '중하단'
        : '하단 이탈'
      : '—';
    const maStr = (ma5 && ma20 && ma60)
      ? ma5 > ma20 && ma20 > ma60 ? '정배열'
        : ma5 < ma20 && ma20 < ma60 ? '역배열'
        : '혼조'
      : '—';
    const volStr = `${volPct >= 0 ? '+' : ''}${volPct.toFixed(0)}% (평균대비)`;

    res.json({
      symbol,
      current,
      rsi: rsiStr, rsiVal: rsi,
      macd: macdStr, macdVal: macdData?.macd,
      bollinger: bollStr,
      bollUpper: boll?.upper, bollMiddle: boll?.middle, bollLower: boll?.lower,
      ma: maStr, ma5, ma20, ma60,
      volume: volStr, volPct,
      candleCount: candles.length,
    });

  } catch (e) {
    res.status(500).json({ error: e.message, symbol });
  }
}
