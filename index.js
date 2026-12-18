(() => {
    'use strict';
    const ctx = () => globalThis.SillyTavern.getContext();
    const { eventSource, eventTypes, extensionSettings } = ctx();
    const settings = extensionSettings.geminiPrefixV1 ??= { enabled: true, extraId: '' };
    const panel = document.createElement('details');
    panel.id = 'tt-gemini-prefix';
    if (document.getElementById(panel.id)) return;
    panel.style.cssText = 'padding:10px;overflow-wrap:anywhere;line-height:1.55';
    panel.innerHTML = `<summary style="cursor:pointer;font-weight:bold">Gemini 4 前缀缓存 · 2.0</summary>
    <label><input type="checkbox"> 优化 Custom 中转和直连的系统提示</label>
    <p>将独立的数字时间行移到连续系统提示末尾。可用 [[TT_DYNAMIC]] 和 [[/TT_DYNAMIC]] 包裹可移动的独立段落。只标记顺序不影响含义的内容。</p>
    <label>额外模型 ID（可选）<input class="text_pole" type="text" placeholder="默认识别 Argon 和 Carbon"></label>
    <p class="state"></p><p class="diff"></p><p class="usage"></p>`;
    const host = document.querySelector('#extensions_settings');
    if (!host) return;
    host.append(panel);
    const toggle = panel.querySelector('[type=checkbox]');
    const extra = panel.querySelector('[type=text]');
    const status = text => { panel.querySelector('.state').textContent = text; };
    toggle.checked = settings.enabled;
    extra.value = settings.extraId || '';
    panel.addEventListener('change', () => {
        settings.enabled = toggle.checked;
        settings.extraId = extra.value.trim();
        ctx().saveSettingsDebounced();
        status(settings.enabled ? '等待下一次请求' : '已停用，原样发送（包括标记）');
    });
    function usage() {
        const chat = ctx().chat || [];
        let last;
        for (let i = chat.length - 1; i >= 0; i--) {
            if (!chat[i].is_user && !chat[i].is_system) { last = chat[i].extra; break; }
        }
        const { input_tokens: total, cached_tokens: hit } = last?.prompt_cache || {};
        const valid = Number.isSafeInteger(total) && total > 0 && Number.isSafeInteger(hit) && hit >= 0 && hit <= total;
        panel.querySelector('.usage').textContent = '本聊天最近回复（' + (last?.model || '未知模型') + '）缓存 ' +
            (valid ? hit + ' / ' + total + ' tokens · ' + (100 * hit / total).toFixed(1) + '%' : '无有效用量数据');
    }
    const diff = panel.querySelector('.diff');
    let previous;
    function reset() {
        previous = null;
        diff.textContent = '';
    }
    panel.addEventListener('change', reset);
    // Compare bounded text fingerprints only. Never log request bodies or URLs.
    function fingerprint(text) {
        let hash = 2166136261;
        for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
        return hash >>> 0;
    }
    function compare(d) {
        if (!Array.isArray(d.messages)) return reset();
        const key = fingerprint(JSON.stringify([ctx().getCurrentChatId?.(), d.chat_completion_source,
            d.custom_url, d.custom_api_format, d.model]));
        const blocks = [];
        for (const [i, msg] of d.messages.entries()) {
            if (blocks.length >= 128 || typeof msg?.content !== 'string') break;
            for (let j = 0; j < Math.max(1, msg.content.length) && blocks.length < 128; j += 256) {
                blocks.push({ i, j, hash: fingerprint(msg.role + ':' + msg.content.slice(j, j + 256)) });
            }
        }
        const old = previous?.key === key ? previous.blocks : null;
        previous = blocks.length ? { key, blocks } : null;
        if (!blocks.length) diff.textContent = '开头没有可比较的纯文本';
        else if (!old) diff.textContent = '已记录文本指纹，等待同一聊天的下一次请求';
        else {
            const change = blocks.find((b, n) => old[n] && (old[n].hash !== b.hash || old[n].i !== b.i));
            diff.textContent = change
                ? '对比上次请求，首个变化区段在第 ' + (change.i + 1) + ' 条消息，第 ' + (change.j + 1) +
                    ' 至 ' + (change.j + 256) + ' 字符范围内。' + (!change.i && !change.j ? '请检查随机头部或时间宏。' : '')
                : '抽查的共同文本区段一致，实际命中请看用量';
        }
    }
    function optimize(d, id) {
        const messages = d.messages;
        if (!Array.isArray(messages)) return '无消息';
        const fixed = [], tail = [];
        const clock = /^(?:当前时间|现在时间|Current time|Current date and time)\s*[:：]\s*(?:\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?[ T]+)?\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM|UTC|GMT|Z|[+-]\d\d:?\d\d))?$/i;
        let n = 0;
        for (const msg of messages) {
            if (msg?.role !== 'system') break;
            if (typeof msg.content !== 'string' || Object.keys(msg).some(k => k !== 'role' && k !== 'content'))
                return '复杂系统消息，已保留原样';
            n++;
            const keep = [];
            const plain = !/(?:`{3}|~{3}|<\/?[a-zA-Z][^>]*>)/.test(msg.content);
            let block = null, changed = false;
            const sep = msg.content.includes('\r\n') ? '\r\n' : '\n';
            for (const line of msg.content.split(/\r?\n/)) {
                const key = line.trim();
                if (key === '[[TT_DYNAMIC]]' && !block) {
                    block = [];
                    changed = true;
                } else if (key === '[[/TT_DYNAMIC]]' && block?.join('').trim()) {
                    tail.push(block.join(sep));
                    block = null;
                } else if (/\[\[\/?TT_DYNAMIC\]\]/.test(line)) {
                    return '标记格式错误，原样发送';
                } else if (block) block.push(line);
                else if (plain && clock.test(key)) {
                    tail.push(line);
                    changed = true;
                } else keep.push(line);
            }
            if (block) return '缺少结束标记，原样发送';
            const content = keep.join(sep);
            if (!changed) fixed.push(msg);
            else if (content.trim()) fixed.push({ ...msg, content });
        }
        if (!tail.length) return id + ' · 未发现可移动段落，原样发送';
        // Replace the outgoing array only. Never edit chat or preset objects.
        d.messages = [...fixed, { role: 'system', content: tail.join('\n') }, ...messages.slice(n)];
        return id + ' · 已将 ' + tail.length + ' 段放在系统提示末尾';
    }
    eventSource.on(eventTypes.CHAT_COMPLETION_SETTINGS_READY, data => {
        try {
            const source = data?.chat_completion_source;
            const relay = source === 'custom';
            const direct = source === 'makersuite' && !data.reverse_proxy;
            const raw = String(data?.model || '').trim();
            const id = raw.replace(/^(?:google\/)?(?:models\/)?/i, '').toLowerCase();
            const match = raw && (['gemini-4-argon', 'gemini-4-carbon'].includes(id) || raw === settings.extraId);
            if (!settings.enabled || !(relay || direct) || !match) {
                reset();
                return status(!settings.enabled ? '已停用，原样发送（包括标记）' : '已跳过，来源或模型不匹配');
            }
            status((relay ? 'Custom 中转' : 'Google 直连') + ' · ' + optimize(data, raw));
            compare(data);
        } catch { reset(); status('无法解析请求'); }
    });
    for (const event of [eventTypes.CHAT_CHANGED, eventTypes.MESSAGE_RECEIVED, eventTypes.GENERATION_ENDED]) {
        if (event) eventSource.on(event, () => {
            if (event === eventTypes.CHAT_CHANGED) {
                reset();
                status(settings.enabled ? '等待请求' : '已停用');
            }
            setTimeout(usage, 0);
        });
    }
    status(settings.enabled ? '等待请求' : '已停用，原样发送（包括标记）');
    usage();
})();
