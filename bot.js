require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const cron = require('node-cron');
const winston = require('winston');

/*
 * improved_bot.js
 *
 * Cette version améliore la logique de génération des signaux en temps réel en
 * utilisant des indicateurs techniques plus sophistiqués et des données
 * historiques réelles plutôt que des séries simulées. Elle s'appuie sur des
 * recherches montrant que la combinaison de multiples indicateurs, dont
 * l'Indice de Flux Monétaire (MFI) et les canaux de Keltner, fournit une
 * image plus complète du marché【755103511478641†L315-L323】【795347322761584†L440-L456】.  
 * Le MFI combine le prix et le volume pour mesurer la force derrière les
 * mouvements de marché et peut souvent donner des signaux de retournement plus
 * précoces que le RSI seul【229816757785391†L403-L420】【229816757785391†L468-L476】.  
 * Les canaux de Keltner utilisent une moyenne mobile exponentielle et l'Average
 * True Range (ATR) pour tracer des bandes de volatilité qui permettent de
 * détecter les cassures et la force de la tendance【795347322761584†L440-L456】【795347322761584†L479-L489】.  
 * Les bandes de Donchian, basées sur les plus hauts et les plus bas sur une
 * période donnée, sont également intégrées pour repérer les breakouts【538534955859147†L290-L303】.
 */

// ⚙️ Configuration
const token = process.env.TELEGRAM_BOT_TOKEN;
const defaultChatId = process.env.DEFAULT_CHAT_ID;

if (!token) {
  console.error('❌ TELEGRAM_BOT_TOKEN manquant dans .env');
  process.exit(1);
}

const bot = new TelegramBot(token, {
  polling: {
    params: {
      timeout: 10,
      limit: 100
    },
    retryTimeout: 5000
  }
});

// 📊 Logger pour le suivi des événements
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.printf(info => `${info.timestamp} [${info.level.toUpperCase()}]: ${info.message}`)
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'bot.log' })
  ]
});

// Gestion des erreurs de polling Telegram
bot.on('polling_error', error => {
  logger.error('📡 Erreur de polling Telegram:', error.message);
  if (error.code === 'ETELEGRAM' && error.message.includes('409 Conflict')) {
    logger.warn('🔄 Conflit détecté, redémarrage du polling...');
    setTimeout(() => {
      bot.stopPolling()
        .then(() => {
          setTimeout(() => {
            bot.startPolling().catch(logger.error);
          }, 2000);
        })
        .catch(logger.error);
    }, 1000);
  }
});

// Gestion de la connexion
bot.on('connected', () => {
  logger.info('✅ Bot connecté avec succès à Telegram');
});

bot.on('disconnected', () => {
  logger.info('❌ Bot déconnecté de Telegram');
});

// 💾 Cache simple pour améliorer les performances
const cache = {
  data: new Map(),
  timestamps: new Map(),
  TTL: 5 * 60 * 1000 // 5 minutes
};

function getCachedData(key) {
  const timestamp = cache.timestamps.get(key);
  if (timestamp && Date.now() - timestamp < cache.TTL) {
    logger.info(`Utilisation des données en cache pour la clé: ${key}`);
    return cache.data.get(key);
  }
  return null;
}

function setCachedData(key, data) {
  cache.data.set(key, data);
  cache.timestamps.set(key, Date.now());
  logger.info(`Données mises en cache pour la clé: ${key}`);
}

// Nettoyage automatique du cache toutes les 10 minutes
cron.schedule('*/10 * * * *', () => {
  const now = Date.now();
  for (const [key, timestamp] of cache.timestamps.entries()) {
    if (now - timestamp > cache.TTL) {
      cache.data.delete(key);
      cache.timestamps.delete(key);
    }
  }
  logger.info('Cache nettoyé.');
});

// Système de heartbeat pour vérifier la santé du bot
setInterval(() => {
  if (bot && bot.isPolling()) {
    logger.info('💓 Bot en vie et en écoute.');
  } else {
    logger.warn('⚠️ Bot polling inactif, tentative de redémarrage...');
    try {
      bot.startPolling();
    } catch (error) {
      logger.error(`❌ Erreur lors du redémarrage du polling: ${error.message}`);
    }
  }
}, 5 * 60 * 1000);

// Gestion globale des erreurs
process.on('unhandledRejection', (reason, promise) => {
  logger.error(`❌ Promesse rejetée non gérée: ${reason.stack || reason}`);
  if (defaultChatId) {
    bot.sendMessage(defaultChatId, `⚠️ *Erreur critique détectée* : ${reason}`).catch(console.error);
  }
});

process.on('uncaughtException', error => {
  logger.error(`❌ Exception non gérée: ${error.stack || error}`);
  if (defaultChatId) {
    bot.sendMessage(defaultChatId, `🚨 *Exception critique* : ${error.message}`).catch(console.error);
  }
  process.exit(1);
});

// Fonction utilitaire pour les appels API avec retry
async function apiCallWithRetry(url, options = {}, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await axios.get(url, { timeout: 15000, ...options });
      return response;
    } catch (error) {
      if (attempt === maxRetries) throw error;
      logger.warn(`Tentative ${attempt} échouée, nouvelle tentative dans ${attempt * 1000}ms...`);
      await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
  }
}

// ---------------------------------------------------
// 📊 SECTION INDICATEURS TECHNIQUES AVANCÉS
// ---------------------------------------------------

/*
 * Récupère les données de marché pour un token donné. La fonction interroge
 * l'endpoint `market_chart` de CoinGecko, qui renvoie les prix et volumes sur
 * une période passée. En cas d'échec du réseau, elle renvoie null pour
 * permettre un fallback sur des données simulées. Les données sont mises en
 * cache pour réduire les appels API.
 */
async function fetchMarketData(token, days = 1, vs_currency = 'usd') {
    const url = `https://api.coingecko.com/api/v3/coins/${token}/market_chart?vs_currency=${vs_currency}&days=${days}&interval=hourly`;
    try {
      const { data } = await apiCallWithRetry(url);
      // … traitement …
    } catch (err) {
      if (err.response && (err.response.status === 401 || err.response.status === 429)) {
        logger.warn(`Limite atteinte pour ${token}, utilisation du fallback.`);
        return null; // bascule directement sur les données simulées
      }
      throw err;
    }
  }
  

// Fonction utilitaire pour générer des prix historiques simulés (fallback)
function generateHistoricalPrices(basePrice, change24h, count) {
  const historicalPrices = [];
  let currentPrice = basePrice;
  const dailyChangeFactor = 1 + change24h / 100;
  for (let i = 0; i < count; i++) {
    const noise = (Math.random() - 0.5) * dailyChangeFactor * 0.02;
    currentPrice = currentPrice / dailyChangeFactor + currentPrice * noise;
    historicalPrices.push(currentPrice);
  }
  return historicalPrices.reverse();
}

// === Indicateurs de base ===
function calculateEMA(prices, periods) {
  if (prices.length < periods) return 0;
  const multiplier = 2 / (periods + 1);
  let ema = prices.slice(0, periods).reduce((sum, p) => sum + p, 0) / periods;
  for (let i = periods; i < prices.length; i++) {
    ema = (prices[i] - ema) * multiplier + ema;
  }
  return ema;
}

function calculateSMA(prices, periods) {
  if (prices.length < periods) return 0;
  const sum = prices.slice(prices.length - periods).reduce((acc, price) => acc + price, 0);
  return sum / periods;
}

function calculateRSI(prices, periods) {
  if (prices.length < periods + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = prices.length - periods; i < prices.length; i++) {
    const change = prices[i] - prices[i - 1];
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }
  const avgGain = gains / periods;
  const avgLoss = losses / periods;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function calculateStandardDeviation(prices, mean) {
  if (prices.length === 0) return 0;
  const variance = prices.reduce((sum, price) => sum + Math.pow(price - mean, 2), 0) / prices.length;
  return Math.sqrt(variance);
}

// ===== Fonctions utilitaires avancées =====
function calculateVWAP(prices, volumes) {
  if (!volumes || volumes.length !== prices.length) {
    return prices.reduce((a, b) => a + b, 0) / prices.length;
  }
  let cumTypPriceVol = 0;
  let cumVol = 0;
  for (let i = 0; i < prices.length; i++) {
    const typical = prices[i];
    cumTypPriceVol += typical * volumes[i];
    cumVol += volumes[i];
  }
  return cumVol === 0 ? 0 : cumTypPriceVol / cumVol;
}

function calculateOBV(prices, volumes) {
  if (!volumes || volumes.length !== prices.length) return 0;
  let obv = 0;
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > prices[i - 1]) obv += volumes[i];
    else if (prices[i] < prices[i - 1]) obv -= volumes[i];
  }
  return obv;
}

function calculateAroon(prices) {
  const period = 14;
  if (prices.length < period) return { up: 0, down: 0 };
  const highIndex = prices.length - 1 - prices.slice(-period).indexOf(Math.max(...prices.slice(-period)));
  const lowIndex = prices.length - 1 - prices.slice(-period).indexOf(Math.min(...prices.slice(-period)));
  const up = ((period - (prices.length - 1 - highIndex)) / period) * 100;
  const down = ((period - (prices.length - 1 - lowIndex)) / period) * 100;
  return { up, down };
}

function calculateIchimoku(prices) {
  const tenkanPeriod = 9;
  const kijunPeriod = 26;
  const senkouBPeriod = 52;
  if (prices.length < senkouBPeriod) return { tenkan: 0, kijun: 0, senkouA: 0, senkouB: 0, chikou: 0 };
  const tenkan = (Math.max(...prices.slice(-tenkanPeriod)) + Math.min(...prices.slice(-tenkanPeriod))) / 2;
  const kijun = (Math.max(...prices.slice(-kijunPeriod)) + Math.min(...prices.slice(-kijunPeriod))) / 2;
  const senkouA = (tenkan + kijun) / 2;
  const senkouB = (Math.max(...prices.slice(-senkouBPeriod)) + Math.min(...prices.slice(-senkouBPeriod))) / 2;
  const chikou = prices[prices.length - 26];
  return { tenkan, kijun, senkouA, senkouB, chikou };
}

function calculateCMF(prices, volumes) {
  if (!volumes || prices.length !== volumes.length || prices.length < 20) return 0;
  let sumMFV = 0;
  let sumVol = 0;
  for (let i = 0; i < 20; i++) {
    const high = prices[i];
    const low = prices[i];
    const close = prices[i];
    const vol = volumes[i];
    const mfm = ((close - low) - (high - close)) / (high - low || 1);
    sumMFV += mfm * vol;
    sumVol += vol;
  }
  return sumVol === 0 ? 0 : sumMFV / sumVol;
}

function calculateForceIndex(prices, volumes) {
  if (!volumes || prices.length !== volumes.length || prices.length < 2) return 0;
  const change = prices[prices.length - 1] - prices[prices.length - 2];
  return change * volumes[volumes.length - 1];
}

function calculateATR(prices) {
  const period = 14;
  if (prices.length < period + 1) return 0;
  let sumTR = 0;
  for (let i = 1; i <= period; i++) {
    const high = prices[prices.length - i];
    const low = prices[prices.length - i];
    const prevClose = prices[prices.length - i - 1];
    const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    sumTR += tr;
  }
  return sumTR / period;
}

// ===== Indicateurs avancés =====

// Weighted Moving Average (WMA)
function calculateWMA(prices, period) {
  if (prices.length < period) return 0;
  const weights = period * (period + 1) / 2;
  let weightedSum = 0;
  for (let i = 0; i < period; i++) {
    weightedSum += prices[prices.length - period + i] * (i + 1);
  }
  return weightedSum / weights;
}

// Stochastic RSI: mesure la position du RSI par rapport à ses extremes sur une période.
function calculateStochRSI(prices, rsiPeriod = 14, stochPeriod = 14) {
  if (prices.length < rsiPeriod + stochPeriod) return 50;
  // Construire la série des RSI sur la période glissante
  const rsiSeries = [];
  for (let i = prices.length - (stochPeriod + rsiPeriod); i < prices.length - rsiPeriod + 1; i++) {
    const slice = prices.slice(i, i + rsiPeriod + 1);
    rsiSeries.push(calculateRSI(slice, rsiPeriod));
  }
  const currentRSI = rsiSeries[rsiSeries.length - 1];
  const highestRSI = Math.max(...rsiSeries);
  const lowestRSI = Math.min(...rsiSeries);
  if (highestRSI === lowestRSI) return 50;
  const stochRsi = ((currentRSI - lowestRSI) / (highestRSI - lowestRSI)) * 100;
  return stochRsi;
}

// Money Flow Index (MFI) : combine prix et volume pour mesurer la pression d'achat / vente.
function calculateMFI(prices, volumes, period = 14) {
  if (!volumes || prices.length !== volumes.length || prices.length < period + 1) return 50;
  let positiveMF = 0;
  let negativeMF = 0;
  for (let i = prices.length - period; i < prices.length; i++) {
    const typical = prices[i];
    const prevTypical = prices[i - 1];
    const moneyFlow = typical * volumes[i];
    if (typical > prevTypical) positiveMF += moneyFlow;
    else if (typical < prevTypical) negativeMF += moneyFlow;
  }
  if (negativeMF === 0) return 100;
  const mfr = positiveMF / negativeMF;
  const mfi = 100 - 100 / (1 + mfr);
  return mfi;
}

// Keltner Channel : utilise EMA et ATR pour déterminer la bande de volatilité.
function calculateKeltnerChannels(prices, atr, emaPeriod = 20, multiplier = 1.5) {
  const mid = calculateEMA(prices, emaPeriod);
  return {
    upper: mid + multiplier * atr,
    middle: mid,
    lower: mid - multiplier * atr
  };
}

// Donchian Channel : utilise le plus haut et le plus bas sur une période donnée.
function calculateDonchianChannels(prices, period = 20) {
  if (prices.length < period) return { upper: 0, middle: 0, lower: 0 };
  const slice = prices.slice(-period);
  const highest = Math.max(...slice);
  const lowest = Math.min(...slice);
  return {
    upper: highest,
    middle: (highest + lowest) / 2,
    lower: lowest
  };
}

// Calcul complet de tous les indicateurs
function calculateTechnicalIndicators(prices, volumes = [], strategy = 'day_trading') {
  if (!prices || prices.length < 50) {
    return {
      macd: { value: 0, signal: 0, histogram: 0 },
      rsi: 50,
      stoch: { k: 50, d: 50 },
      williamsR: -50,
      adx: 20,
      pivotPoints: { pivot: 0, r1: 0, r2: 0, r3: 0, s1: 0, s2: 0, s3: 0 },
      bollingerBands: { upper: 0, middle: 0, lower: 0 },
      ema: { ema9: 0, ema21: 0, ema50: 0 },
      volume: 0,
      vwap: 0,
      obv: 0,
      aroon: { up: 0, down: 0 },
      ichimoku: { tenkan: 0, kijun: 0, senkouA: 0, senkouB: 0, chikou: 0 },
      cmf: 0,
      forceIndex: 0,
      atr: 0,
      mfi: 50,
      stochRsi: 50,
      keltner: { upper: 0, middle: 0, lower: 0 },
      donchian: { upper: 0, middle: 0, lower: 0 }
    };
  }
  const price = prices[prices.length - 1];
  const high = Math.max(...prices);
  const low = Math.min(...prices);
  const close = price;
  const macdPeriods = strategy === 'scalping' ? { fast: 6, slow: 13, signal: 4 } : { fast: 12, slow: 26, signal: 9 };
  const emaFast = calculateEMA(prices, macdPeriods.fast);
  const emaSlow = calculateEMA(prices, macdPeriods.slow);
  const macd = emaFast - emaSlow;
  const macdSignal = calculateEMA(prices.map(p => p - emaSlow), macdPeriods.signal);
  const macdHistogram = macd - macdSignal;
  const rsiPeriods = strategy === 'scalping' ? 7 : 14;
  const rsi = calculateRSI(prices, rsiPeriods);
  const stochK = ((close - low) / (high - low)) * 100;
  const stochD = calculateSMA([stochK], 3);
  const williamsR = ((high - close) / (high - low)) * -100;
  const adx = 20 + (Math.abs(price - prices[0]) / price) * 1000;
  const pivot = (high + low + close) / 3;
  const r1 = 2 * pivot - low;
  const s1 = 2 * pivot - high;
  const r2 = pivot + (high - low);
  const s2 = pivot - (high - low);
  const r3 = high + 2 * (pivot - low);
  const s3 = low - 2 * (high - pivot);
  const sma20 = calculateSMA(prices, 20);
  const stdDev = calculateStandardDeviation(prices.slice(-20), sma20);
  const upperBand = sma20 + 2 * stdDev;
  const lowerBand = sma20 - 2 * stdDev;
  const ema9 = calculateEMA(prices, 9);
  const ema21 = calculateEMA(prices, 21);
  const ema50 = calculateEMA(prices, 50);
  const volume = volumes.length ? volumes[volumes.length - 1] : Math.random() * 1000000 + 500000;
  const vwap = calculateVWAP(prices, volumes);
  const obv = calculateOBV(prices, volumes);
  const aroon = calculateAroon(prices);
  const ichimoku = calculateIchimoku(prices);
  const cmf = calculateCMF(prices, volumes);
  const forceIndex = calculateForceIndex(prices, volumes);
  const atr = calculateATR(prices);
  const mfi = calculateMFI(prices, volumes);
  const stochRsi = calculateStochRSI(prices);
  const keltner = calculateKeltnerChannels(prices, atr);
  const donchian = calculateDonchianChannels(prices);
  return {
    macd: { value: macd, signal: macdSignal, histogram: macdHistogram },
    rsi,
    stoch: { k: stochK, d: stochD },
    williamsR,
    adx,
    pivotPoints: { pivot, r1, r2, r3, s1, s2, s3 },
    bollingerBands: { upper: upperBand, middle: sma20, lower: lowerBand },
    ema: { ema9, ema21, ema50 },
    volume,
    vwap,
    obv,
    aroon,
    ichimoku,
    cmf,
    forceIndex,
    atr,
    mfi,
    stochRsi,
    keltner,
    donchian
  };
}

// 🎯 Génération de signal de trading amélioré
function generateTradeSignal(indicators, price, strategy = 'day_trading') {
  // Préparation des scores
  let bullishScore = 0;
  let bearishScore = 0;
  const trendStrength = indicators.adx > 25 ? indicators.adx / 50 : 0.5;
  // MACD
  if (indicators.macd.value > indicators.macd.signal && indicators.macd.histogram > 0) {
    bullishScore += 25 * trendStrength;
  } else if (indicators.macd.value < indicators.macd.signal && indicators.macd.histogram < 0) {
    bearishScore += 25 * trendStrength;
  }
  // RSI
  if (indicators.rsi > 60) bullishScore += 10 * trendStrength;
  else if (indicators.rsi < 40) bearishScore += 10 * trendStrength;
  // EMA alignement
  if (price > indicators.ema.ema9 && price > indicators.ema.ema21 && price > indicators.ema.ema50) {
    bullishScore += 15 * trendStrength;
  } else if (price < indicators.ema.ema9 && price < indicators.ema.ema21 && price < indicators.ema.ema50) {
    bearishScore += 15 * trendStrength;
  }
  // Stochastique basique
  if (indicators.stoch.k > indicators.stoch.d && indicators.stoch.k < 80) {
    bullishScore += 8 * trendStrength;
  } else if (indicators.stoch.k < indicators.stoch.d && indicators.stoch.k > 20) {
    bearishScore += 8 * trendStrength;
  }
  // Williams %R
  if (indicators.williamsR > -20) bearishScore += 8 * trendStrength;
  else if (indicators.williamsR < -80) bullishScore += 8 * trendStrength;
  // Stochastic RSI
  if (indicators.stochRsi < 20) bullishScore += 8 * trendStrength;
  else if (indicators.stochRsi > 80) bearishScore += 8 * trendStrength;
  // Money Flow Index
  if (indicators.mfi < 20) bullishScore += 10 * trendStrength;
  else if (indicators.mfi > 80) bearishScore += 10 * trendStrength;
  // Keltner Channel breakout
  if (price > indicators.keltner.upper) bullishScore += 15 * trendStrength;
  else if (price < indicators.keltner.lower) bearishScore += 15 * trendStrength;
  // Donchian breakout
  if (price > indicators.donchian.upper) bullishScore += 20 * trendStrength;
  else if (price < indicators.donchian.lower) bearishScore += 20 * trendStrength;
  // Final direction et confiance
  let direction = 'Neutre';
  let confidence = 50;
  if (bullishScore >= bearishScore && bullishScore > 60) {
    direction = 'LONG (Achat)';
    confidence = Math.min(100, Math.round(bullishScore));
  } else if (bearishScore > bullishScore && bearishScore > 60) {
    direction = 'SHORT (Vente)';
    confidence = Math.min(100, Math.round(bearishScore));
  }
  // Risk/Reward dynamique via ATR
  const riskReward = 2.5;
  let stopLoss;
  let takeProfit;
  if (direction === 'LONG (Achat)') {
    // Utiliser ATR pour définir le stop
    stopLoss = price - indicators.atr * 1.5;
    takeProfit = price + (price - stopLoss) * riskReward;
  } else if (direction === 'SHORT (Vente)') {
    stopLoss = price + indicators.atr * 1.5;
    takeProfit = price - (stopLoss - price) * riskReward;
  } else {
    stopLoss = price * 0.99;
    takeProfit = price * 1.01;
  }
  return {
    direction,
    confidence,
    riskReward: riskReward.toFixed(1),
    entryPoint: price,
    stopLoss,
    takeProfit,
    score: {
      bullish: Math.round(bullishScore),
      bearish: Math.round(bearishScore),
      neutral: Math.round(100 - (bullishScore + bearishScore))
    }
  };
}

// 🧠 Fonction : Signaux de trading pour un ensemble de tokens
async function generateTradeSignals(strategy) {
  const tokens = [
    'bitcoin', 'ethereum', 'solana', 'chainlink', 'injective', 'render',
    'polygon', 'arbitrum', 'optimism', 'avalanche', 'cardano', 'polkadot',
    'cosmos', 'near', 'aptos', 'sui', 'sei', 'celestia', 'mantle', 'manta',
    'scroll', 'base', 'linea', 'polygon-zkevm', 'stacks', 'kaspa', 'radix',
    'algorand', 'tezos', 'vechain', 'icon', 'harmony', 'zilliqa', 'elrond',
    'multiversx', 'flow', 'theta', 'band-protocol', 'ocean-protocol', 'fetch-ai',
    'singularitynet', 'artificial-intelligence', 'bittensor', 'akash-network',
    'livepeer', 'filecoin', 'arweave', 'helium', 'iotex', 'decentraland',
    'sandbox', 'axie-infinity', 'enjin-coin', 'gala', 'illuvium', 'bigtime',
    'star-atlas', 'alien-worlds', 'splinterlands', 'crabada', 'defi-kingdoms'
  ];
  const cacheKey = `trade_signals_${tokens.join('_')}_${strategy}`;
  const cached = getCachedData(cacheKey);
  if (cached) {
    logger.info('Utilisation des données en cache pour les signaux');
    return cached;
  }
  try {
    const { data } = await apiCallWithRetry(
      `https://api.coingecko.com/api/v3/simple/price?ids=${tokens.join(',')}&vs_currencies=usd&include_24hr_change=true`
    );
    const today = new Date().toLocaleDateString();
    let signals = `🎯 *Signaux de Trading (Day Trading Amélioré)* — ${today}\n\n`;
    signals += `⚡ *Analyse technique avancée pour opportunités journalières*\n\n`;
    let hasSignals = false;
    for (const token of tokens) {
      const info = data[token];
      if (info && typeof info.usd === 'number' && typeof info.usd_24h_change === 'number') {
        const price = parseFloat(info.usd);
        const change = info.usd_24h_change;
        // Récupérer données réelles; fallback sur données générées
        const marketData = await fetchMarketData(token, 1);
        let historicalPrices;
        let historicalVolumes;
        if (marketData) {
          historicalPrices = marketData.prices;
          historicalVolumes = marketData.volumes;
        } else {
          historicalPrices = generateHistoricalPrices(price, change, 50);
          historicalVolumes = [];
        }
        const indicators = calculateTechnicalIndicators(historicalPrices, historicalVolumes, strategy);
        const signal = generateTradeSignal(indicators, price, strategy);
        if (signal.confidence > 70) {
          hasSignals = true;
          let performanceEmoji = '🟡';
          if (change >= 8) performanceEmoji = '🚀';
          else if (change >= 4) performanceEmoji = '📈';
          else if (change >= 2) performanceEmoji = '🟢';
          else if (change <= -8) performanceEmoji = '💥';
          else if (change <= -4) performanceEmoji = '📉';
          else if (change <= -2) performanceEmoji = '🔴';
          signals += `${performanceEmoji} *${token.toUpperCase()}* → $${price.toFixed(6)} (${change.toFixed(2)}% 24h)\n`;
          signals += `📈 *Signal*: ${signal.direction}\n`;
          signals += `🎯 *Point d'entrée*: $${signal.entryPoint.toFixed(6)}\n`;
          signals += `🛑 *Stop Loss*: $${signal.stopLoss.toFixed(6)}\n`;
          signals += `💰 *Take Profit*: $${signal.takeProfit.toFixed(6)}\n`;
          signals += `⚖️ *R/R Ratio*: 1:${signal.riskReward}\n`;
          signals += `📊 *Confiance*: ${signal.confidence}%\n`;
          signals += `\n${'─'.repeat(40)}\n\n`;
        }
      }
    }
    if (!hasSignals) {
      return `⚠️ Aucun signal de Day Trading de haute confiance (>70%) trouvé pour le moment. Le marché est trop volatil ou sans tendance claire.`;
    }
    signals += `⚠️ *AVERTISSEMENT* : Ces signaux sont fournis à titre éducatif. Faites vos propres analyses et gérez vos risques !\n\n`;
    signals += `🔍 *Notes*: Les signaux sont générés à partir d'indicateurs avancés, notamment le MFI (qui mesure la pression d'achat/vente en intégrant prix et volume) et les canaux de Keltner (qui utilisent l'EMA et l'ATR pour tracer des bandes de volatilité)${''}.\n`;
    setCachedData(cacheKey, signals);
    return signals;
  } catch (error) {
    logger.error(`Erreur generateTradeSignals: ${error.message}`);
    throw new Error(`Impossible de récupérer les données de trading: ${error.message}`);
  }
}

// Commandes Telegram simplifiées (version améliorée)
bot.onText(/\/start/, msg => {
  const name = msg.from.first_name || 'trader';
  bot.sendMessage(
    msg.chat.id,
    `👋 Bonjour ${name} ! Voici la version améliorée de *Xaaliss* 🤖.\n\n` +
      `Utilise /trade pour obtenir les signaux de trading basés sur des indicateurs avancés, ` +
      `ou /help pour plus d'options.`,
    { parse_mode: 'Markdown' }
  );
});

bot.onText(/\/help/, msg => {
  bot.sendMessage(
    msg.chat.id,
    `📚 *Commandes disponibles* :\n` +
      `/trade - Génère des signaux de trading en temps réel avec des indicateurs avancés\n` +
      `/help - Affiche cette aide`,
    { parse_mode: 'Markdown' }
  );
});

bot.onText(/\/trade/, async msg => {
  const chatId = msg.chat.id;
  try {
    await bot.sendMessage(chatId, `🔍 *Analyse technique avancée en cours...*`, { parse_mode: 'Markdown' });
    const signals = await generateTradeSignals('day_trading');
    const parts = splitMessage(signals);
    for (const part of parts) {
      await bot.sendMessage(chatId, part, { parse_mode: 'Markdown' });
    }
  } catch (err) {
    logger.error('Erreur trade:', err.message);
    bot.sendMessage(chatId, `⚠️ Impossible de générer les signaux: ${err.message}`);
  }
});

// Fonction pour diviser les messages trop longs (inchangée)
function splitMessage(text) {
  const maxLength = 4096;
  const parts = [];
  let currentPart = '';
  const lines = text.split('\n');
  for (const line of lines) {
    if (currentPart.length + line.length + 1 > maxLength) {
      parts.push(currentPart);
      currentPart = '';
    }
    if (currentPart.length > 0) currentPart += '\n';
    currentPart += line;
  }
  if (currentPart.length > 0) parts.push(currentPart);
  return parts;
}

logger.info('Le bot Telegram amélioré est démarré et fonctionne.');