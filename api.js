(function (window) {
    'use strict';
    const CONFIG = {
        telegramBotToken: '',
        telegramChatId: '',
        orderWebhookUrl: '',
        baseCurrency: 'RUB',
        fallbackRates: { RUB: 1, KZT: 5.2, USD: 0.011, EUR: 0.010, BYN: 0.035, UAH: 0.45, GBP: 0.0085, CNY: 0.078, TRY: 0.37 }
    };
    const AppAPI = {
        config: CONFIG,
        async translate(text, sourceLang = 'auto', targetLang = 'ru') {
            if (!text || !text.trim()) return text;
            const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 25000);
            let res;
            try {
                res = await fetch(url, { signal: controller.signal });
            } catch (error) {
                if (error && error.name === 'AbortError') throw new Error('Google не ответил за 25 секунд. Попробуем повторить запрос.');
                throw new Error('Не удалось связаться с Google Translate. Проверьте интернет и повторите попытку.');
            } finally {
                clearTimeout(timeout);
            }
            if (!res.ok) {
                const error = new Error(res.status === 429
                    ? 'Google временно ограничил частоту запросов (429). Перевод можно продолжить позже.'
                    : 'Google Translate временно недоступен (HTTP ' + res.status + ').');
                error.status = res.status;
                throw error;
            }
            let data;
            try {
                data = await res.json();
            } catch (error) {
                throw new Error('Google вернул ответ, который не удалось прочитать. Повторите попытку.');
            }
            // Google Translate's public web endpoint is unofficial and may change without notice.
            if (Array.isArray(data) && Array.isArray(data[0])) {
                const translated = data[0].map(item => (item && item[0]) || '').join('');
                if (translated) return translated;
            }
            throw new Error('Google вернул неожиданный ответ. Повторите попытку.');
        },
        async getExchangeRates() {
            try {
                const res = await fetch('https://open.er-api.com/v6/latest/RUB');
                const data = await res.json();
                if (data && data.result === 'success' && data.rates) {
                    return { rates: data.rates, isLive: true, updatedAt: new Date().toLocaleDateString('ru-RU') };
                }
            } catch (e) {}
            return { rates: CONFIG.fallbackRates, isLive: false, updatedAt: 'базовый курс' };
        },
        async submitOrder(orderData) {
            const savedOrders = JSON.parse(localStorage.getItem('mirror_translator_orders') || '[]');
            savedOrders.push({ id: 'ORD-' + Date.now().toString().slice(-6), date: new Date().toISOString(), status: 'Новая', ...orderData });
            localStorage.setItem('mirror_translator_orders', JSON.stringify(savedOrders));
            return { ok: true };
        }
    };
    window.AppAPI = AppAPI;
})(window);