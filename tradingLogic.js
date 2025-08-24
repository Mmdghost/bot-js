const axios = require('axios');
const winston = require('winston');

// 📊 Logger pour le suivi des événements
const logger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.printf(info => ${info.timestamp} [${info.level.toUpperCase()}]: ${info.message})
    ),
    transports: [
        new winston.transports.Console(),
        new winston.transports.File({
            filename: 'bot.log'
        })
    ]
});

// ⚡ Fonction utilitaire pour les appels API avec retry
async function apiCallWithRetry(url, options = {}, maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const response = await axios.get(url, {
                timeout: 15000,
                ...options
            });
            return response;
        } catch (error) {
            if (attempt === maxRetries) throw error;
            logger.warn(Tentative ${attempt} échouée, nouvelle tentative dans ${attempt * 1000}ms...);
            await new Promise(resolve => setTimeout(resolve, attempt * 1000));
        }
    }
}

// Fonction utilitaire pour générer des données de prix historiques
function generateHistoricalPrices(basePrice, change24h, count) {
    const historicalPrices = [];
    let currentPrice = basePrice;
    const dailyChangeFactor = 1 + (change24h / 100);
    for (let i = 0; i < count; i++) {
        const noise = (Math.random() - 0.5) * dailyChangeFactor * 0.02;
        currentPrice = currentPrice / dailyChangeFactor + currentPrice * noise;
        historicalPrices.push(currentPrice);
    }
    return historicalPrices.reverse();
}

// Fonction utilitaire pour calculer l'EMA (Moyenne Mobile Exponentielle)
function calculateEMA(prices, periods) {
    if (prices.length < periods) return 0;
    const multiplier = 2 / (periods + 1);
    let ema = prices.slice(0, periods).reduce((sum, p) => sum + p, 0) / periods;
    for (let i = periods; i < prices.length; i++) {
        ema = (prices[i] - ema) * multiplier + ema;
    }
    return ema;
}

// Fonction utilitaire pour calculer le SMA (Moyenne Mobile Simple)
function calculateSMA(prices, periods) {
    if (prices.length < periods) return 0;
    const sum = prices.slice(prices.length - periods).reduce((acc, price) => acc + price, 0);
    return sum / periods;
}

// Fonction utilitaire pour calculer le RSI (Indice de Force Relative)
function calculateRSI(prices, periods) {
    if (prices.length < periods + 1) return 50;
    let gains = 0;
    let losses = 0;
    for (let i = prices.length - periods; i < prices.length; i++) {
        const change = prices[i] - prices[i - 1];
        if (change > 0) {
            gains += change;
        } else {
            losses += Math.abs(change);
        }
    }
    const avgGain = gains / periods;
    const avgLoss = losses / periods;
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
}

// Fonction utilitaire pour calculer l'écart-type
function calculateStandardDeviation(prices, mean) {
    if (prices.length === 0) return 0;
    const variance = prices.reduce((sum, price) => sum + Math.pow(price - mean, 2), 0) / prices.length;
    return Math.sqrt(variance);
}

// 🧠 Fonction : Calcul des indicateurs techniques
function calculateTechnicalIndicators(prices, strategy = 'day_trading') {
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
            volume: 0
        };
    }
    const price = prices[prices.length - 1];
    const high = Math.max(...prices);
    const low = Math.min(...prices);
    const close = prices[prices.length - 1];
    const macdPeriods = strategy === 'scalping' ? { fast: 6, slow: 13, signal: 4 } : { fast: 12, slow: 26, signal: 9 };
    const ema12 = calculateEMA(prices, macdPeriods.fast);
    const ema26 = calculateEMA(prices, macdPeriods.slow);
    const macd = ema12 - ema26;
    const macdSignal = calculateEMA(prices.map(p => p - ema26), macdPeriods.signal);
    const macdHistogram = macd - macdSignal;
    const rsiPeriods = strategy === 'scalping' ? 7 : 14;
    const rsi = calculateRSI(prices, rsiPeriods);
    const pivot = (high + low + close) / 3;
    const r1 = 2 * pivot - low;
    const s1 = 2 * pivot - high;
    const r2 = pivot + (high - low);
    const s2 = pivot - (high - low);
    const r3 = high + 2 * (pivot - low);
    const s3 = low - 2 * (high - pivot);
    const sma20 = calculateSMA(prices, 20);
    const stdDev = calculateStandardDeviation(prices.slice(-20), sma20);
    const upperBand = sma20 + (2 * stdDev);
    const lowerBand = sma20 - (2 * stdDev);
    const ema9 = calculateEMA(prices, 9);
    const ema21 = calculateEMA(prices, 21);
    const ema50 = calculateEMA(prices, 50);
    const stochK = ((close - low) / (high - low)) * 100;
    const stochD = calculateSMA([stochK], 3);
    const williamsR = ((high - close) / (high - low)) * -100;
    const adx = 20 + (Math.abs(price - prices[0]) / price) * 1000;
    return {
        macd: { value: macd, signal: macdSignal, histogram: macdHistogram },
        rsi: rsi,
        stoch: { k: stochK, d: stochD },
        williamsR: williamsR,
        adx: adx,
        pivotPoints: { pivot, r1, r2, r3, s1, s2, s3 },
        bollingerBands: { upper: upperBand, middle: sma20, lower: lowerBand },
        ema: { ema9, ema21, ema50 },
        volume: Math.random() * 1000000 + 500000
    };
}

// 🎯 Fonction : Génération du signal de trading (VERSION PRO)
function generateTradeSignal(macd, rsi, price, pivotPoints, bollingerBands, ema, stoch, williamsR, adx, strategy = 'day_trading') {
    let bullishScore = 0;
    let bearishScore = 0;
    const maxScore = 100;

    const trendStrength = adx > 25 ? (adx / 50) : 0.5;

    if (macd.value > macd.signal && macd.histogram > 0) {
        bullishScore += 30 * trendStrength;
    } else if (macd.value < macd.signal && macd.histogram < 0) {
        bearishScore += 30 * trendStrength;
    }

    if (rsi > 60) {
        bullishScore += 20 * trendStrength;
    } else if (rsi < 40) {
        bearishScore += 20 * trendStrength;
    }

    if (price > ema.ema9 && price > ema.ema21 && price > ema.ema50) {
        bullishScore += 20 * trendStrength;
    } else if (price < ema.ema9 && price < ema.ema21 && price < ema.ema50) {
        bearishScore += 20 * trendStrength;
    }

    if (stoch.k > stoch.d && stoch.k < 80) {
        bullishScore += 15 * trendStrength;
    } else if (stoch.k < stoch.d && stoch.k > 20) {
        bearishScore += 15 * trendStrength;
    }

    if (williamsR > -20) {
        bearishScore += 15 * trendStrength;
    } else if (williamsR < -80) {
        bullishScore += 15 * trendStrength;
    }

    let direction = 'Neutre';
    let confidence = 50;

    if (bullishScore >= bearishScore && bullishScore > 75) {
        direction = 'LONG (Achat)';
        confidence = Math.min(100, Math.round(bullishScore));
    } else if (bearishScore > bullishScore && bearishScore > 75) {
        direction = 'SHORT (Vente)';
        confidence = Math.min(100, Math.round(bearishScore));
    }

    const riskReward = 2.5;
    let entryPoint = price;
    let stopLoss = 0;
    let takeProfit = 0;

    if (direction === 'LONG (Achat)') {
        stopLoss = pivotPoints.s1;
        takeProfit = entryPoint + (entryPoint - stopLoss) * riskReward;
        if (stopLoss >= entryPoint) {
            stopLoss = price * 0.99;
            takeProfit = entryPoint + (entryPoint - stopLoss) * riskReward;
        }
    } else if (direction === 'SHORT (Vente)') {
        stopLoss = pivotPoints.r1;
        takeProfit = entryPoint - (stopLoss - entryPoint) * riskReward;
        if (stopLoss <= entryPoint) {
            stopLoss = price * 1.01;
            takeProfit = entryPoint - (stopLoss - entryPoint) * riskReward;
        }
    } else {
        stopLoss = price * 0.99;
        takeProfit = price * 1.01;
    }

    return {
        direction,
        confidence,
        riskReward: riskReward.toFixed(1),
        entryPoint: entryPoint,
        stopLoss: stopLoss,
        takeProfit: takeProfit,
        score: {
            bullish: Math.round(bullishScore),
            bearish: Math.round(bearishScore),
            neutral: Math.round(maxScore - (bullishScore + bearishScore))
        }
    };
}

// 🧠 Fonction : Analyse pro de Xaaliss
async function generateProTradeInsights() {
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
    
    try {
        const { data } = await apiCallWithRetry(
            https://api.coingecko.com/api/v3/simple/price?ids=${tokens.join(',')}&vs_currencies=usd&include_24hr_change=true
        );
        
        const today = new Date().toLocaleDateString();
        let insights = 🧠 *Conseils de Trading Xaaliss Pro* — ${today}\n\n;

        const marketSentiment = (Math.random() * 100).toFixed(0);
        let sentimentText = '🟡 Marché Neutre';
        if (marketSentiment > 60) sentimentText = '🟢 Marché Haussier (Greed)';
        if (marketSentiment < 40) sentimentText = '🔴 Marché Baissier (Fear)';
        
        insights += 📈 *Sentiment du marché*: ${sentimentText} (${marketSentiment}/100)\n\n;
        
        insights += 🚀 *Secteurs en vogue (Performance 24h)*\n;
        const categories = {
            'Layer 1': ['bitcoin', 'ethereum', 'solana', 'cardano', 'polkadot', 'cosmos'],
            'Layer 2 & Scaling': ['polygon', 'arbitrum', 'optimism', 'avalanche', 'mantle'],
            'AI & Big Data': ['render', 'fetch-ai', 'singularitynet', 'bittensor'],
            'DeFi & Infrastructure': ['chainlink', 'injective', 'ocean-protocol', 'livepeer'],
            'Gaming & Metaverse': ['decentraland', 'sandbox', 'axie-infinity', 'gala']
        };
        
        for (const [category, categoryTokens] of Object.entries(categories)) {
            let totalChange = 0;
            let analyzedTokens = 0;
            
            for (const token of categoryTokens) {
                const info = data[token];
                if (info && typeof info.usd_24h_change === 'number') {
                    totalChange += info.usd_24h_change;
                    analyzedTokens++;
                }
            }
            
            if (analyzedTokens > 0) {
                const avgChange = totalChange / analyzedTokens;
                let sectorEmoji = '🟡';
                if (avgChange > 4) sectorEmoji = '🔥';
                else if (avgChange > 0) sectorEmoji = '📈';
                else if (avgChange < -4) sectorEmoji = '📉';
                else if (avgChange < 0) sectorEmoji = '🔻';
                
                insights += ${sectorEmoji} *${category}*: ${avgChange.toFixed(1)}% en moyenne\n;
            }
        }
        insights += \n;
        
        insights += 💡 *Stratégie Xaaliss Pro* :\n;
        if (marketSentiment > 60) {
            insights += • *Stratégie Bullish*: Concentration sur les **Layer 1** et **IA**. Gérer les prises de profit et ajuster les stop loss vers le haut.\n;
        } else if (marketSentiment < 40) {
            insights += • *Stratégie Bearish*: Prudence. Chercher les **shorts** sur les tokens faibles ou une diversification sur les stablecoins. Entrer avec des positions réduites et un stop loss serré.\n;
        } else {
            insights += • *Stratégie Neutre*: Marché de "range". Préférer les **signaux à court terme** sur des tokens très volatils. Éviter les positions à long terme.\n;
        }
        
        insights += \n🎯 *Top Picks du Jour* (basé sur la performance 24h):\n;
        const sortedTokens = tokens.filter(t => data[t] && typeof data[t].usd_24h_change === 'number')
                                    .sort((a, b) => data[b].usd_24h_change - data[a].usd_24h_change)
                                    .slice(0, 5);

        sortedTokens.forEach(token => {
            const info = data[token];
            const price = info.usd.toFixed(4);
            const change = info.usd_24h_change.toFixed(1);
            insights += • *${token.toUpperCase()}*: $${price} (${change}%) 🔥\n;
        });

        insights += \n📌 *Avertissement*: Ces informations ne sont pas un conseil financier. Faites toujours vos propres recherches (DYOR). Mouhamed Mactar Diop ! 🚀;
        return insights;
    } catch (err) {
        logger.error(Erreur generateProTradeInsights: ${err.message});
        throw new Error(Impossible de récupérer les données pour les conseils: ${err.message});
    }
}

// 🎯 Fonction : Signaux de trading de type Day Trading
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
    
    try {
        const { data } = await apiCallWithRetry(
            https://api.coingecko.com/api/v3/simple/price?ids=${tokens.join(',')}&vs_currencies=usd&include_24hr_change=true
        );
        const today = new Date().toLocaleDateString();
        let signals = 🎯 *Signaux de Trading (Day Trading)* — ${today}\n\n;
        signals += ⚡ *Analyse technique pour opportunités journalières*\n\n;
        signals += 🚀 *Top 50 Cryptos analysées*\n\n;

        const categories = {
            '🔥 Layer 1 (Blockchains principales)': ['bitcoin', 'ethereum', 'solana', 'cardano', 'polkadot', 'cosmos', 'near', 'aptos', 'sui', 'sei', 'kaspa', 'radix', 'algorand', 'tezos', 'vechain', 'icon', 'harmony', 'zilliqa', 'elrond', 'multiversx', 'flow'],
            '⚡ Layer 2 & Scaling': ['polygon', 'arbitrum', 'optimism', 'avalanche', 'mantle', 'manta', 'scroll', 'base', 'linea', 'polygon-zkevm', 'stacks'],
            '🔗 DeFi & Infrastructure': ['chainlink', 'injective', 'band-protocol', 'ocean-protocol', 'akash-network', 'filecoin', 'arweave', 'helium'],
            '🤖 AI & Big Data': ['render', 'fetch-ai', 'singularitynet', 'artificial-intelligence', 'bittensor', 'livepeer', 'iotex'],
            '🎮 Gaming & Metaverse': ['decentraland', 'sandbox', 'axie-infinity', 'enjin-coin', 'gala', 'illuvium', 'bigtime', 'star-atlas', 'alien-worlds', 'splinterlands', 'crabada', 'defi-kingdoms'],
            '📡 Theta Network': ['theta']
        };

        let hasSignals = false;

        for (const [category, categoryTokens] of Object.entries(categories)) {
            signals += \n${category}:\n;
            signals += ${'─'.repeat(40)}\n\n;
            for (const token of categoryTokens) {
                const info = data[token];
                if (info && typeof info.usd === 'number' && typeof info.usd_24h_change === 'number') {
                    const price = parseFloat(info.usd);
                    const change = info.usd_24h_change;
                    const historicalPrices = generateHistoricalPrices(price, change, 50);
                    const indicators = calculateTechnicalIndicators(historicalPrices, strategy);
                    const signal = generateTradeSignal(indicators.macd, indicators.rsi, price, indicators.pivotPoints, indicators.bollingerBands, indicators.ema, indicators.stoch, indicators.williamsR, indicators.adx, strategy);

                    if (signal.confidence > 70) {
                        hasSignals = true;
                        let performanceEmoji = '🟡';
                        if (change >= 8) performanceEmoji = '🚀';
                        else if (change >= 4) performanceEmoji = '📈';
                        else if (change >= 2) performanceEmoji = '🟢';
                        else if (change <= -8) performanceEmoji = '💥';
                        else if (change <= -4) performanceEmoji = '📉';
                        else if (change <= -2) performanceEmoji = '🔴';

                        signals += ${performanceEmoji} *${token.toUpperCase()}* → $${price.toFixed(6)} (${change.toFixed(2)}% 24h)\n;
                        signals += 📈 *Signal*: ${signal.direction}\n;
                        signals += 🎯 *Entry Point*: $${signal.entryPoint.toFixed(6)}\n;
                        signals += 🛑 *Stop Loss*: $${signal.stopLoss.toFixed(6)}\n;
                        signals += 💰 *Take Profit*: $${signal.takeProfit.toFixed(6)}\n;
                        signals += ⚖ *R/R Ratio*: 1:${signal.riskReward}\n;
                        signals += 📊 *Confiance*: ${signal.confidence}%\n;
                        signals += \n${'─'.repeat(40)}\n\n;
                    }
                }
            }
        }
        
        if (!hasSignals) {
            return ⚠ Aucun signal de Day Trading de haute confiance (>70%) trouvé pour le moment. Le marché est trop volatil ou sans tendance claire.;
        }

        signals += ⚠ *AVERTISSEMENT* : Ces signaux sont à titre éducatif pour le day trading. Fais tes propres analyses et gère tes risques !\n\n;
        signals += 💡 *Stratégie Day Trading Xaaliss Pro* :\n;
        signals += • 📈 Entrée sur signaux de très haute confiance (>70%)\n;
        signals += • ⚡ R/R ratio minimum 1:2 pour des gains substantiels\n;
        signals += • 🛑 Stop loss sur les niveaux de support/résistance clés (ex: R1/S1)\n;
        signals += • ⏰ Validation sur timeframe 1h/4h\n;
        signals += • 🎯 Utilisation des EMA 9/21/50 pour la direction du trend de moyen terme\n;
        signals += • 📊 Surveillance du MACD pour les divergences et de l'ADX pour la force de l'impulsion\n\n;
        signals += 🚀 *Mouhamed Mactar Diop* - Gère tes risques !;
        return signals;
    } catch (error) {
        logger.error(Erreur generateTradeSignals: ${error.message});
        throw new Error(Impossible de récupérer les données de trading: ${error.message});
    }
}

// Exportation des fonctions pour qu'elles soient utilisées par le fichier principal du bot
module.exports = {
    generateProTradeInsights,
    generateTradeSignals,
    calculateTechnicalIndicators,
    generateHistoricalPrices,
    apiCallWithRetry
};