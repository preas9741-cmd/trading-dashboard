export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET');

  const FINNHUB_KEY = process.env.FINNHUB_KEY;
  if (!FINNHUB_KEY) return res.status(500).json({ error: 'FINNHUB_KEY 환경변수 없음' });

  async function fhQuote(symbol) {
    const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_KEY}`);
    const d = await r.json();
    if (!d || d.c === 0 || d.c === null) throw new Error(`데이터 없음: ${symbol}`);
    return { price: d.c, change: d.d, pct: d.dp, high: d.h, low: d.l, open: d.o, prev: d.pc };
  }

  async function fhNews() {
    const to   = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 48 * 3600 * 1000).toISOString().slice(0, 10);
    const r = await fetch(`https://finnhub.io/api/v1/news?category=general&from=${from}&to=${to}&token=${FINNHUB_KEY}`);
    const d = await r.json();
    return (d || []).slice(0, 8).map(n => ({
      title:  (n.headline || '').slice(0, 80),
      time:   n.datetime ? new Date(n.datetime * 1000).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '—',
      source: n.source || 'Finnhub',
      url:    n.url || '',
      market: 'US'
    }));
  }

  try {
    // 지수 ETF + 주요 종목 병렬 수집
    const symbols = {
      spy:    'SPY',     // S&P500 ETF
      qqq:    'QQQ',     // 나스닥100 ETF
      dia:    'DIA',     // 다우 ETF
      vix:    'CBOE:VIX',
      wti:    'NYMEX:CL1!',
      usdkrw: 'OANDA:USD_KRW',
      nvda:   'NVDA',
      aapl:   'AAPL',
      msft:   'MSFT',
      meta:   'META',
      googl:  'GOOGL',
      amzn:   'AMZN',
      amd:    'AMD',
      tsm:    'TSM',
      spy2:   'SPY',
      qqq2:   'QQQ',
    };

    const keys = Object.keys(symbols);
    const results = await Promise.allSettled(keys.map(k => fhQuote(symbols[k])));
    const data = {};
    keys.forEach((k, i) => {
      data[k] = results[i].status === 'fulfilled' ? results[i].value : null;
    });

    const news = await fhNews().catch(() => []);

    res.json({
      market: {
        sp500:         data.spy?.price,    sp500_rate:    data.spy?.pct,
        nasdaq:        data.qqq?.price,    nasdaq_rate:   data.qqq?.pct,
        dow:           data.dia?.price,    dow_rate:      data.dia?.pct,
        vix:           data.vix?.price,
        wti:           data.wti?.price,    wti_rate:      data.wti?.pct,
        usdkrw:        data.usdkrw?.price, usdkrw_change: data.usdkrw?.change,
      },
      stocks: [
        { symbol: 'NVDA',  ...data.nvda  },
        { symbol: 'AAPL',  ...data.aapl  },
        { symbol: 'MSFT',  ...data.msft  },
        { symbol: 'META',  ...data.meta  },
        { symbol: 'GOOGL', ...data.googl },
        { symbol: 'AMZN',  ...data.amzn  },
        { symbol: 'AMD',   ...data.amd   },
        { symbol: 'TSM',   ...data.tsm   },
      ].filter(s => s.price),
      news,
    });

  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
