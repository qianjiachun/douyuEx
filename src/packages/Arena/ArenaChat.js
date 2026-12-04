class ArenaChat {
    constructor(panel, aside, canSend) {
        this.panel = panel;
        this.aside = aside;
        this.canSend = canSend;
        this.log = panel.querySelector("[role=log]");
        this.input = panel.querySelector(".ex-arena-compose input");
        this.feedback = panel.querySelector(".ex-arena-feedback");
        this.connection = panel.querySelector(".ex-arena-chat-state");
        this.form = this.input.form;
        this.submit = this.form.querySelector("button");
        this.updateComposer();
        this.rows = [];
        this.ids = new Set();
        this.events = new AbortController();
        const options = {signal: this.events.signal};
        this.form.addEventListener("submit", event => {
            event.preventDefault();
            this.send();
        }, options);
        this.input.addEventListener("input", () => {
            this.feedback.textContent = "";
            this.updateComposer();
        }, options);
        this.input.addEventListener("keydown", event => {
            if (event.key === "Enter" && (event.isComposing || event.keyCode === 229 || this.composing))
                event.preventDefault();
        }, options);
        this.input.addEventListener("compositionstart", () => this.composing = true, options);
        this.input.addEventListener("compositionend", () => this.composing = false, options);
    }
    updateComposer() {
        this.input.readOnly = !!this.pending;
        this.submit.disabled = !!this.pending || !this.input.value.trim();
        this.submit.textContent = this.pending ? "发送中…" : "发送";
        this.submit.setAttribute("aria-busy", String(!!this.pending));
    }
    subscribe(room) {
        this.socket = new Ex_WebSocket_UnLogin(room, packet => {
            if (!this.canSend() || !packet.startsWith("type@=chatmsg/")) return;
            const fields = Object.create(null);
            for (const part of packet.split("/")) {
                const split = part.indexOf("@=");
                if (split > 0) fields[part.slice(0, split)] = stt_unescape(part.slice(split + 2));
            }
            if (!fields.txt || (fields.rid && fields.rid !== room)) return;
            const id = fields.cid || fields.dmid;
            if (id && this.ids.has(id)) return;
            if (id) {
                this.ids.add(id);
                if (this.ids.size > 320) this.ids.delete(this.ids.values().next().value);
            }
            this.rows.push({name:fields.nn, text:fields.txt, own:!!fields.uid && fields.uid === String(getUID())});
            if (this.rows.length > 160) this.rows.shift();
            this.schedule();
        }, state => {
            this.connection.textContent = {connecting:"连接中", open:"", reconnecting:"正在重连", closed:"弹幕连接已断开"}[state];
        });
    }
    schedule() {
        if (this.panel.hidden || this.paintTimer || !this.rows.length) return;
        this.paintTimer = setTimeout(() => {
            this.paintTimer = 0;
            if (this.panel.hidden) return;
            const follow = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 24;
            const batch = document.createDocumentFragment();
            for (const row of this.rows.splice(0)) {
                const line = document.createElement("div");
                if (row.name) {
                    const author = document.createElement("b");
                    author.textContent = row.name + " ";
                    if (row.own) author.className = "is-own";
                    line.append(author);
                }
                line.append(document.createTextNode(row.text));
                batch.append(line);
            }
            this.log.append(batch);
            while (this.log.childElementCount > 160) this.log.firstElementChild.remove();
            if (follow) this.log.scrollTop = this.log.scrollHeight;
        }, 90);
    }
    reason() {
        const notices = document.querySelectorAll(".ChatSend-error,.ChatSend-tip,.ChatSend-tips,.MuteStatus,.dy-Message,.Message-content,.public-DropMessage,.passport-login-pop");
        for (const node of notices) {
            const text = node.textContent.trim();
            if (/禁言|频繁|登录|冷却|稍后|失败|限制|字数/.test(text) &&
                (node.getClientRects().length || (this.aside.contains(node) && getComputedStyle(node).display !== "none")))
                return text.slice(0, 100);
        }
        return "";
    }
    send() {
        const draft = this.input.value;
        if (this.pending || this.composing || !draft.trim()) return;
        if (!this.canSend()) { this.feedback.textContent = "正在确认直播间"; return; }
        const native = this.aside.querySelector(".ChatSend-txt");
        const button = this.aside.querySelector(".ChatSend-button");
        if (!native || !button) { this.feedback.textContent = "斗鱼发送框暂不可用"; return; }
        if (!getUID()) { this.feedback.textContent = "请先登录斗鱼后发送"; return; }

        const value = () => "value" in native ? native.value : native.textContent;
        const write = text => {
            if ("value" in native) {
                const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(native), "value")?.set;
                if (setter) setter.call(native, text); else native.value = text;
            } else native.innerText = text;
            native.dispatchEvent(new Event("input", {bubbles:true}));
        };
        const previous = value();
        write(draft);
        const finish = (error, changing = false) => {
            clearInterval(this.checkSend);
            this.pending = false;
            this.restoreDraft = null;
            if (native.isConnected && (!value() || value() === draft)) write(changing ? "" : previous);
            if (!error && this.input.value === draft) this.input.value = "";
            this.feedback.textContent = error;
            this.updateComposer();
        };
        this.restoreDraft = changing => finish("", changing);
        if (button.disabled || button.getAttribute("aria-disabled") === "true") {
            finish(this.reason() || "斗鱼暂时无法发送，请稍后重试"); return;
        }
        this.pending = true;
        this.feedback.textContent = "";
        this.updateComposer();
        this.input.focus({preventScroll:true});
        button.click();
        const start = performance.now();
        const check = () => {
            const reason = this.reason();
            if (reason) return finish(reason);
            const elapsed = performance.now() - start;
            if (!value() && elapsed >= 1500) return finish("");
            if (elapsed >= 3000) finish("暂未确认发送，草稿已保留");
        };
        this.checkSend = setInterval(check, 100);
        check();
    }
    open(yes) {
        this.panel.hidden = !yes;
        if (yes) {
            this.schedule();
            this.input.focus({preventScroll:true});
        }
    }
    close(changing) {
        this.socket?.close();
        this.events.abort();
        clearTimeout(this.paintTimer);
        clearInterval(this.checkSend);
        this.restoreDraft?.(changing);
        this.rows.length = 0;
    }
}
