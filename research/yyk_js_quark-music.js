(function () {
    "use strict";

    const pending = new Map();
    const client = new window.QuarkMusicSDK.Client("/quark-music.php");

    function metadata(music) {
        return {
            name: String(music.name || "").trim(),
            artist: String(music.artist || "").trim(),
            album: String(music.album || "").trim()
        };
    }

    function showShare(modal, song) {
        if (!modal || !modal.isConnected || !song || song.status !== "ready" || !song.share_url) return false;
        if (song.expires_at && song.expires_at * 1000 <= Date.now()) return false;

        let url;
        try {
            url = new URL(song.share_url);
        } catch {
            return false;
        }
        if (url.origin !== "https://pan.quark.cn" || url.username || url.password ||
            !/^\/s\/[\w-]+\/?$/.test(url.pathname)) return false;

        const lyric = modal.querySelector(".info-lyricdown");
        if (!lyric) return false;
        if (modal.querySelector(".info-quark")) return true;

        // const link = document.createElement("a");
        // link.className = "info-btn info-quark";
        // link.style.marginLeft = "10px";
        // link.style.textDecoration = "none";
        // link.href = url.href;
        // link.target = "_blank";
        // link.rel = "noopener noreferrer";
        // link.textContent = "夸克";
        // lyric.after(link);
        // if (song.passcode) {
        //     const passcode = document.createElement("small");
        //     passcode.style.marginLeft = "6px";
        //     passcode.textContent = "提取码 " + song.passcode;
        //     link.after(passcode);
        // }
        modal.querySelector(".info-quark-status")?.remove();
        return true;
    }

    function showStatus(modal, message) {
        if (!modal || !modal.isConnected || modal.querySelector(".info-quark")) return;
        const lyric = modal.querySelector(".info-lyricdown");
        if (!lyric) return;
        let status = modal.querySelector(".info-quark-status");
        if (!status) {
            status = document.createElement("small");
            status.className = "info-quark-status";
            status.style.marginLeft = "10px";
            status.setAttribute("role", "status");
            lyric.after(status);
        }
        status.textContent = message;
    }

    function lookup(music, modal) {
        const query = metadata(music);
        if (!query.name || !query.artist) return;

        // Keep each result tied to the layer that requested it.
        const params = new URLSearchParams({ action: "lookup", ...query });
        fetch("/quark-music.php?" + params, { cache: "no-store" })
            .then(response => response.json())
            .then(result => {
                if (result.found) showShare(modal, result.song);
            }).catch(() => {});
    }

    function collect(trackReference, modal) {
        if (modal?.querySelector(".info-quark")) return;
        if (!trackReference) {
            showStatus(modal, "请重新搜索或刷新歌单后提交夸克收录");
            return;
        }

        let submission = pending.get(trackReference);
        if (!submission) {
            submission = client.submit(trackReference)
                .catch(error => {
                    if (error.body) return error.body;
                    throw error;
                })
                .finally(() => pending.delete(trackReference));
            pending.set(trackReference, submission);
        }

        showStatus(modal, "正在提交夸克收录…");
        submission.then(result => {
            if (showShare(modal, result.song)) return;
            if (result.song?.status === "queued" || result.song?.status === "working") {
                showStatus(modal, "已加入夸克收录队列");
                return;
            }
            showStatus(modal, result.message || result.error || "夸克收录暂不可用");
        }).catch(() => showStatus(modal, "夸克收录暂不可用"));
    }

    window.quarkMusic = { lookup, collect };
})();
