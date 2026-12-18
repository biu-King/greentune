(function (root) {
    "use strict";

    class RequestError extends Error {
        constructor(status, body) {
            const message = body && (body.message || body.error);
            super(typeof message === "string" ? message : "夸克收录请求失败");
            this.name = "QuarkMusicRequestError";
            this.status = status;
            this.body = body;
        }
    }

    class Client {
        constructor(endpoint) {
            if (typeof endpoint !== "string" || !endpoint.trim()) {
                throw new TypeError("请配置本站的夸克收录入口");
            }
            const url = new URL(endpoint, root.location.href);
            if (url.origin !== root.location.origin || url.username || url.password ||
                !["http:", "https:"].includes(url.protocol)) {
                throw new TypeError("夸克收录入口必须与页面同源");
            }
            this.endpoint = url.href;
        }

        submit(trackId) {
            return this.request("submit", trackId);
        }

        lookup(trackId) {
            return this.request("lookup", trackId);
        }

        async request(action, trackId) {
            if (typeof trackId !== "string" || !trackId || trackId.length > 8192 ||
                /[\x00-\x20\x7f]/.test(trackId)) {
                throw new TypeError("歌曲标识格式有误");
            }
            const url = new URL(this.endpoint);
            url.searchParams.set("action", action);
            const options = {
                cache: "no-store",
                credentials: "same-origin",
                redirect: "error",
                headers: { Accept: "application/json" },
            };
            if (action === "lookup") {
                url.searchParams.set("track_id", trackId);
            } else {
                url.searchParams.delete("track_id");
                options.method = "POST";
                options.headers["Content-Type"] = "application/json";
                options.body = JSON.stringify({ track_id: trackId });
            }
            let response;
            try {
                response = await root.fetch(url.href, options);
            } catch {
                throw new RequestError(0, { message: "无法连接夸克收录入口" });
            }
            let body;
            try {
                body = await response.json();
            } catch {
                throw new RequestError(response.status, { message: "夸克收录入口响应格式有误" });
            }
            if (!body || typeof body !== "object" || Array.isArray(body)) {
                throw new RequestError(response.status, { message: "夸克收录入口响应格式有误" });
            }
            if (!response.ok) throw new RequestError(response.status, body);
            return body;
        }
    }

    root.QuarkMusicSDK = Object.freeze({ Client, RequestError });
})(window);
