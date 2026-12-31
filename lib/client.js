/**
 * dsh-session-cleaner — Client half.
 *
 * 三块能力：
 *   1. 侧栏会话 `···` 菜单里的红色「删除」项 → 确认后移入回收站；
 *   2. 侧栏底部「会话回收站」按钮（与会话管理同款位置/适配）→ 面板：
 *      标题与正文搜索、工作区筛选、排序、恢复、彻底删除（单条/批量/清空）；
 *   3. shell.overlay 确认框（菜单关闭后仍存活，自带深浅色主题）。
 *
 * No build step: DSH loads this file as a Cordis client bundle via the
 * dsh.client declaration in package.json.
 */
window.__ModuleLoader__.load({
  id: "dsh-session-cleaner",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const { useState, useEffect, useMemo, useRef, useSyncExternalStore } = React;

    const h = (type, props, ...children) => React.createElement(type, props, ...children);

    const NS = "session-cleaner";
    const API = "/session-cleaner/api";
    const TRASH_ICON_KEY = "session-cleaner.trash";

    // apply(ctx) 时挂上的宿主上下文引用，供恢复后刷新侧栏、删除后清主视图用。
    let hostCtx = undefined;

    const zh = {
      "menu.delete": "删除",
      "dialog.retention": "回收站保留 30 天，之后自动清除。",
      "trash.nextPurge": "下次自动清理 {time}",
      "dialog.cancel": "取消",
      "dialog.error": "操作失败：{message}",
      "dialog.close": "关闭",
      "toast.trashed": "会话已删除至回收站",
      "toast.trashFailed": "移入回收站失败：{message}",
      "toast.sessionActive": "请先结束并关闭会话，再删除",
      "toast.liveHandleUnavailable": "当前宿主没有可用的官方销毁句柄；请完整重启后重试，若仍提示则该会话可能是从不受支持的入口创建，暂不支持强制删除",
      "toast.backendUnsupported": "当前存储配置不受支持，未做任何修改",
      "toast.sessionPending": "该空白会话尚未写入磁盘，请先发送一条消息后再删除",
      "force.title": "强制删除已打开的会话？",
      "force.message": "该会话仍被 DSH 打开或最近浏览保留。强制删除会停止并关闭它，可能中断当前回答。若关闭后的安全检查失败，会话可能已关闭但不会移入回收站。",
      "force.confirm": "强制删除",
      "force.busy": "正在强制关闭…",
      "info.cwd": "工作目录",
      "info.turns": "对话轮次",
      "info.userMessages": "用户消息",
      "info.toolCalls": "工具调用",
      "info.size": "大小",
      "unit.turns": "轮",
      "unit.messages": "条",
      "unit.calls": "次",
      "trash.title": "会话回收站",
      "trash.count": "共 {n} 项 · 占用 {size}",
      "trash.search": "搜索标题",
      "trash.searchContent": "搜正文",
      "trash.searchContentHint": "同时搜索提问与回复正文",
      "trash.searching": "正在搜索正文…",
      "trash.workspaceAll": "全部工作区",
      "trash.sortDeleted": "删除时间",
      "trash.sortTitle": "标题",
      "trash.sortSize": "大小",
      "trash.sortTurns": "轮次",
      "trash.selectAll": "全选",
      "trash.deselectAll": "全不选",
      "trash.selected": "已选 {n} 项",
      "trash.restoreSelected": "恢复所选",
      "trash.purgeSelected": "彻底删除所选",
      "trash.emptyBin": "清空回收站",
      "trash.confirmPurge": "确认彻底删除所选 {n} 项？此操作不可恢复。",
      "trash.confirmEmpty": "确认清空回收站（共 {n} 项）？此操作不可恢复。",
      "trash.confirm": "确认",
      "trash.restored": "已恢复到侧栏",
      "trash.restoredArchived": "已恢复到归档列表",
      "trash.restoredMixed": "已恢复（部分回到归档列表）",
      "trash.restoreScheduleWarning": "{n} 个定时任务未能自动恢复，请在定时任务中手动检查",
      "trash.purged": "已彻底删除",
      "trash.partialFailure": "{failed} 项未能彻底删除（共 {total} 项）：{details}",
      "trash.restorePartialFailure": "恢复失败 {failed} 项（共 {total} 项）：{details}",
      "trash.failureInvalid": "响应格式异常",
      "trash.failureEmpty": "删除结果为空",
      "trash.failureUnknown": "未知会话",
      "trash.failureNotDeleted": "未删除",
      "trash.emptyDone": "回收站已清空",
      "trash.deletedAt": "删除于",
      "trash.emptyState": "回收站是空的",
      "trash.searchHit": "{n} 处匹配",
      "trash.viewLog": "查看对话记录",
      "sort.asc": "升序",
      "sort.desc": "降序",
      "sort.toggleLabel": "切换排序方向，当前{direction}",
      "detail.back": "返回",
      "detail.title": "对话记录",
      "detail.questions": "提问记录（共 {n} 条）",
      "detail.turn": "第 {n} 轮",
      "detail.tools": "工具 {n} 次",
      "detail.noQuestions": "这个会话没有提问记录（可能是空白会话或子代理会话）。",
      "detail.loading": "正在读取对话记录…",
      "detail.you": "你",
      "detail.assistant": "助手",
      "detail.expand": "展开第 {n} 轮",
      "detail.collapse": "折叠第 {n} 轮",
      "toast.viewTrash": "查看回收站",
      "toast.openTrashFailed": "打开回收站失败",
      "trash.searchLabel": "搜索会话",
      "trash.workspaceFilterLabel": "按工作区筛选",
      "trash.sortLabel": "排序方式",
      "trash.selectItem": "选择会话：{title}",
      "trash.restoreOne": "恢复",
      "trash.restoreOneLabel": "恢复会话：{title}",
      "trash.viewLogLabel": "查看对话记录：{title}",
      "trash.countFiltered": "显示 {shown} / 共 {total} 项 · 占用 {size}",
      "trash.loading": "正在读取回收站…",
      "trash.loadFailed": "回收站读取失败：{message}",
      "trash.retry": "重试",
      "toast.trashActionFailed": "移入回收站失败",
      "trash.searchFailed": "正文搜索失败：{message}",
      "trash.noMatches": "没有匹配的会话",
      "trash.clearFilters": "清除筛选",
      "trash.confirmTitle": "确认彻底删除"
    };
    const en = {
      "menu.delete": "Delete",
      "dialog.retention": "The recycle bin keeps sessions for 30 days, then clears them automatically.",
      "trash.nextPurge": "next auto-purge {time}",
      "dialog.cancel": "Cancel",
      "dialog.error": "Operation failed: {message}",
      "dialog.close": "Close",
      "toast.trashed": "Session moved to recycle bin",
      "toast.trashFailed": "Failed to move to recycle bin: {message}",
      "toast.sessionActive": "Finish and close the session before deleting it",
      "toast.liveHandleUnavailable": "No official disposal handle is available. Fully restart DSH and retry; if it still appears, this session may have been created through an unsupported entry point, so force delete cannot close it.",
      "toast.backendUnsupported": "This storage configuration is unsupported; nothing was changed",
      "toast.sessionPending": "This blank session has not been written to disk yet. Send it one message, then delete it.",
      "force.title": "Force delete this open session?",
      "force.message": "DSH still keeps this session open or in recent views. Force delete stops and closes it, and may interrupt the current answer. If a post-close safety check fails, the session may already be closed but will not move to the recycle bin.",
      "force.confirm": "Force delete",
      "force.busy": "Force closing…",
      "info.cwd": "Workspace",
      "info.turns": "Turns",
      "info.userMessages": "User messages",
      "info.toolCalls": "Tool calls",
      "info.size": "Size",
      "unit.turns": "turns",
      "unit.messages": "messages",
      "unit.calls": "calls",
      "trash.title": "Recycle bin",
      "trash.count": "{n} items · {size}",
      "trash.search": "Search titles",
      "trash.searchContent": "Content",
      "trash.searchContentHint": "Also search message content",
      "trash.searching": "Searching content…",
      "trash.workspaceAll": "All workspaces",
      "trash.sortDeleted": "Deleted time",
      "trash.sortTitle": "Title",
      "trash.sortSize": "Size",
      "trash.sortTurns": "Turns",
      "trash.selectAll": "Select all",
      "trash.deselectAll": "Deselect all",
      "trash.selected": "{n} selected",
      "trash.restoreSelected": "Restore selected",
      "trash.purgeSelected": "Delete selected forever",
      "trash.emptyBin": "Empty recycle bin",
      "trash.confirmPurge": "Permanently delete the selected {n} item(s)? This cannot be undone.",
      "trash.confirmEmpty": "Empty the recycle bin ({n} items)? This cannot be undone.",
      "trash.confirm": "Confirm",
      "trash.restored": "Restored to sidebar",
      "trash.restoredArchived": "Restored to the archive",
      "trash.restoredMixed": "Restored (some into the archive)",
      "trash.restoreScheduleWarning": "{n} scheduled task(s) could not be restored automatically; check Schedules",
      "trash.purged": "Deleted forever",
      "trash.partialFailure": "{failed} item(s) could not be deleted forever (of {total}): {details}",
      "trash.restorePartialFailure": "Failed to restore {failed} of {total} item(s): {details}",
      "trash.failureInvalid": "invalid response",
      "trash.failureEmpty": "empty delete result",
      "trash.failureUnknown": "unknown session",
      "trash.failureNotDeleted": "not deleted",
      "trash.emptyDone": "Recycle bin emptied",
      "trash.deletedAt": "Deleted",
      "trash.emptyState": "The recycle bin is empty",
      "trash.searchHit": "{n} hits",
      "trash.viewLog": "View conversation",
      "sort.asc": "Ascending",
      "sort.desc": "Descending",
      "sort.toggleLabel": "Toggle sort direction, currently {direction}",
      "detail.back": "Back",
      "detail.title": "Conversation log",
      "detail.questions": "Questions ({n})",
      "detail.turn": "Turn {n}",
      "detail.tools": "{n} tool calls",
      "detail.noQuestions": "No questions recorded (this may be a blank or subagent session).",
      "detail.loading": "Loading conversation…",
      "detail.you": "You",
      "detail.assistant": "Assistant",
      "detail.expand": "Expand turn {n}",
      "detail.collapse": "Collapse turn {n}",
      "toast.viewTrash": "View recycle bin",
      "toast.openTrashFailed": "Could not open the recycle bin",
      "trash.searchLabel": "Search sessions",
      "trash.workspaceFilterLabel": "Filter by workspace",
      "trash.sortLabel": "Sort by",
      "trash.selectItem": "Select session: {title}",
      "trash.restoreOne": "Restore",
      "trash.restoreOneLabel": "Restore session: {title}",
      "trash.viewLogLabel": "View conversation: {title}",
      "trash.countFiltered": "Showing {shown} of {total} · {size}",
      "trash.loading": "Loading the recycle bin…",
      "trash.loadFailed": "Could not load the recycle bin: {message}",
      "trash.retry": "Retry",
      "toast.trashActionFailed": "Could not move the session to the recycle bin",
      "trash.searchFailed": "Content search failed: {message}",
      "trash.noMatches": "No matching sessions",
      "trash.clearFilters": "Clear filters",
      "trash.confirmTitle": "Confirm permanent deletion"
    };

    const formatBytes = (bytes) => {
      if (!Number.isFinite(bytes) || bytes < 0) return "?";
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + " MB";
      return (bytes / 1024 / 1024 / 1024).toFixed(2) + " GB";
    };

    const formatTime = (ms) => {
      if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
      try {
        const d = new Date(ms);
        const pad = (n) => String(n).padStart(2, "0");
        return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
      } catch { return "—"; }
    };

    /**
     * 详情请求的 latest-wins 令牌：用户点“返回”、关闭弹窗或重新打开时，
     * 旧请求即使随后返回也不能再把详情页弹回来。
     */
    function createLatestRequest() {
      let current = 0;
      return {
        begin() { current += 1; return current; },
        invalidate() { current += 1; },
        isCurrent(token) { return token === current; }
      };
    }

    const callApi = async (path, payload) => {
      const response = await fetch(API + path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload || {})
      });
      // 宿主自己的 409/404/400 错误响应仍是结构化 JSON（带 code、
      // forceAvailable 等字段），必须原样返回；只有网关/认证层的非 JSON
      // 纯文本失败才降级成 HTTP 文本错误。若统一吞成 error 字符串，前端
      // 会丢失 forceAvailable，强制删除确认框就永远出不来。
      if (response && response.ok === false && typeof response.text === "function") {
        let text = "";
        try { text = await response.text(); } catch { /* unreadable body */ }
        let data;
        try { data = text.trim() === "" ? undefined : JSON.parse(text); }
        catch { data = undefined; }
        if (data !== null && typeof data === "object" && !Array.isArray(data)) return data;
        return {
          ok: false,
          error: ("HTTP " + (response.status ?? "error") + (text ? ": " + String(text).slice(0, 300) : "")).trim()
        };
      }
      return response.json();
    };

    // 彻底删除/清空是批量语义：HTTP 200 只代表请求已处理，必须逐项确认 deleted=true。
    // 任一项失败或响应形状异常都不能显示“已彻底删除/已清空”。
    const purgeFailureOf = (result, allowEmpty = false, t = key => key) => {
      const rows = Array.isArray(result?.results) ? result.results : undefined;
      if (rows === undefined) return { count: 1, total: 0, details: [t("trash.failureInvalid")] };
      if (rows.length === 0) {
        return allowEmpty ? null : { count: 1, total: 0, details: [t("trash.failureEmpty")] };
      }
      const failed = rows.filter(row => row?.deleted !== true);
      if (failed.length === 0) return null;
      return {
        count: failed.length,
        total: rows.length,
        details: failed.map(row => {
          const id = typeof row?.sessionId === "string" && row.sessionId !== "" ? row.sessionId : t("trash.failureUnknown");
          const reason = typeof row?.error === "string" && row.error !== "" ? row.error
            : typeof row?.reason === "string" && row.reason !== "" ? row.reason
              : t("trash.failureNotDeleted");
          return id + ": " + reason;
        })
      };
    };

    // 批量恢复逐项尝试：失败项全部列出，不因第一项失败就放弃后面的会话。
    const restoreFailureText = (failures, total, t) => {
      if (!Array.isArray(failures) || failures.length === 0) return "";
      return t("trash.restorePartialFailure")
        .replace("{failed}", String(failures.length))
        .replace("{total}", String(total))
        .replace("{details}", failures.map(item => item.id + ": " + item.message).join("；"));
    };

    const refreshSidebar = async (sessionId) => {
      // DSH 0.4 的公开 Client sessions 服务仍提供 refresh()。移动文件不会经过
      // session/disposed，因此必须显式刷新 Host 权威列表；否则客户端内存里
      // 的旧摘要会因工作区记账已摘除而被 DSH 显示在“未分组”。
      try {
        if (typeof hostCtx?.sessions?.refresh === "function") {
          await hostCtx.sessions.refresh();
          return;
        }
      } catch { /* best-effort */ }
      // 向未来版本退化时的兜底：至少刷新单个会话的投影。
      try {
        if (typeof sessionId === "string" && typeof hostCtx?.sessions?.refreshProjections === "function") {
          await hostCtx.sessions.refreshProjections(sessionId);
        }
      } catch { /* best-effort */ }
    };

    // 所有颜色直接消费 DSH 的语义 token；SclModal 只用官方 useTheme 区分阴影。

    /** 极简 Markdown 渲染（无构建环境，手写常用子集）：
     *  代码块/行内代码/标题/加粗/无序与有序列表/引用/链接。
     */
    function renderMarkdown(src) {
      const inline = (text, keyPrefix) => {
        const nodes = [];
        const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\))/g;
        let last = 0;
        let m;
        let n = 0;
        while ((m = re.exec(text)) !== null) {
          if (m.index > last) nodes.push(text.slice(last, m.index));
          const tok = m[0];
          if (tok.startsWith("`")) {
            nodes.push(h("code", { key: keyPrefix + "-i" + n++ }, tok.slice(1, -1)));
          } else if (tok.startsWith("**")) {
            nodes.push(h("strong", { key: keyPrefix + "-b" + n++ }, tok.slice(2, -2)));
          } else {
            const mm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            nodes.push(h("span", { key: keyPrefix + "-l" + n++, className: "scl-mdLink" }, mm[1] + "（" + mm[2] + "）"));
          }
          last = m.index + tok.length;
        }
        if (last < text.length) nodes.push(text.slice(last));
        return nodes;
      };
      const blocks = [];
      const lines = String(src).split("\n");
      const isBlockStart = (line) => /^\s*(```|#{1,4}\s|[-*]\s+|\d+[.)]\s+|>\s?)/.test(line);
      let i = 0;
      let key = 0;
      while (i < lines.length) {
        const line = lines[i];
        if (line.trim() === "") { i++; continue; }
        if (/^\s*```/.test(line)) {
          const code = [];
          i++;
          while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
          if (i < lines.length) i++;
          blocks.push(h("pre", { key: "k" + key++ }, h("code", null, code.join("\n"))));
          continue;
        }
        const heading = line.match(/^(#{1,4})\s+(.*)$/);
        if (heading) {
          const level = heading[1].length;
          blocks.push(h("div", { key: "k" + key++, style: { fontWeight: 700, fontSize: level <= 2 ? 15 : 13.5, margin: "8px 0 4px" } }, inline(heading[2], "h" + key)));
          i++;
          continue;
        }
        if (/^\s*[-*]\s+/.test(line)) {
          const items = [];
          while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*]\s+/, "")); i++; }
          blocks.push(h("div", { key: "k" + key++, style: { margin: "4px 0", display: "flex", flexDirection: "column", gap: 2 } },
            items.map((item, j) => h("div", { key: j, style: { display: "flex", gap: 6 } },
              h("span", { className: "scl-mdMarker" }, "•"),
              h("span", { style: { flex: 1 } }, inline(item, "li" + key + "-" + j))
            ))
          ));
          continue;
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
          const items = [];
          while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+[.)]\s+/, "")); i++; }
          blocks.push(h("div", { key: "k" + key++, style: { margin: "4px 0", display: "flex", flexDirection: "column", gap: 2 } },
            items.map((item, j) => h("div", { key: j, style: { display: "flex", gap: 6 } },
              h("span", { className: "scl-mdMarker" }, String(j + 1) + "."),
              h("span", { style: { flex: 1 } }, inline(item, "ol" + key + "-" + j))
            ))
          ));
          continue;
        }
        if (/^\s*>\s?/.test(line)) {
          const quote = [];
          while (i < lines.length && /^\s*>\s?/.test(lines[i])) { quote.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
          blocks.push(h("blockquote", { key: "k" + key++, className: "scl-mdQuote" }, inline(quote.join("\n"), "q" + key)));
          continue;
        }
        const para = [line];
        i++;
        while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(lines[i])) { para.push(lines[i]); i++; }
        blocks.push(h("p", { key: "k" + key++, style: { margin: "4px 0" } }, inline(para.join("\n"), "p" + key)));
      }
      return blocks;
    }

    // ───────────────────────── 原生轻提示与直接移入回收站 ─────────────────────────
    // 提示走 DSH 官方 contextMenus.notify：与宿主同一套主题、播报和可访问性。

    function notifyUser(text, success = false, action) {
      try {
        if (typeof hostCtx?.contextMenus?.notify === "function") {
          hostCtx.contextMenus.notify(text, success, action);
          return;
        }
      } catch { /* notification is best-effort */ }
      try { console.warn("session-cleaner:", text); } catch { /* ignore */ }
    }

    let forceDeleteState = null; // { sessionId }
    const forceDeleteListeners = new Set();
    const forceDeleteStore = {
      open(sessionId) {
        forceDeleteState = { sessionId };
        forceDeleteListeners.forEach(listener => listener());
      },
      close(sessionId) {
        if (forceDeleteState === null) return;
        if (typeof sessionId === "string" && forceDeleteState.sessionId !== sessionId) return;
        forceDeleteState = null;
        forceDeleteListeners.forEach(listener => listener());
      },
      subscribe(listener) { forceDeleteListeners.add(listener); return () => forceDeleteListeners.delete(listener); },
      getSnapshot: () => forceDeleteState
    };
    const useForceDeleteState = () => useSyncExternalStore(forceDeleteStore.subscribe, forceDeleteStore.getSnapshot, forceDeleteStore.getSnapshot);

    function shouldOfferForceDelete(response, force) {
      return !force && !!response && response.code === "session-active" && response.forceAvailable === true;
    }

    function forceDeletePayload(sessionId, force) {
      return force === true ? { sessionId, force: true } : { sessionId };
    }

    async function performTrash(sessionId, t, { force = false } = {}) {
      try {
        const r = await callApi("/trash", forceDeletePayload(sessionId, force));
        if (r && r.ok) {
          forceDeleteStore.close(sessionId);
          await refreshSidebar();
          notifyUser(t("toast.trashed"), true, {
            label: t("toast.viewTrash"),
            run: () => openTrashUi(),
            failureLabel: t("toast.openTrashFailed")
          });
          return r;
        }
        if (shouldOfferForceDelete(r, force)) {
          forceDeleteStore.open(sessionId);
          return r;
        }
        forceDeleteStore.close(sessionId);
        if ((r && r.code === "live-handle-unavailable") || (r && r.reason === "live-handle-unavailable")) {
          notifyUser(t("toast.liveHandleUnavailable"));
        } else if (r && r.code === "session-active") {
          notifyUser(t("toast.sessionActive"));
        } else if (r && r.code === "session-pending") {
          notifyUser(t("toast.sessionPending"));
        } else if (r && (r.code === "unsupported-backend" || r.code === "backend-path-mismatch")) {
          notifyUser(t("toast.backendUnsupported"));
        } else {
          notifyUser(t("toast.trashFailed").replace("{message}", (r && r.error) || "unknown"));
        }
        return r;
      } catch (error) {
        forceDeleteStore.close(sessionId);
        notifyUser(t("toast.trashFailed").replace("{message}", String(error)));
        return { ok: false, error: String(error) };
      }
    }

    // ───────────────────────── 样式：只消费 DSH 语义 token ─────────────────────────

    const CSS = `
.scl-layer{position:fixed;inset:0;z-index:11000;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-mask-1)}
.scl-panel{position:relative;width:480px;max-width:94vw;max-height:82vh;overflow:auto;border-radius:10px;padding:18px 20px;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);outline:none}
.scl-layer[data-color-scheme=dark] .scl-panel{box-shadow:0 16px 48px rgba(0,0,0,.45)}
.scl-layer[data-color-scheme=light] .scl-panel{box-shadow:0 16px 48px rgba(0,0,0,.16)}
.scl-panelSmall{width:380px}
.scl-close{position:absolute;top:8px;right:8px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:16px;line-height:1;padding:0}
.scl-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.scl-close:disabled{opacity:.45;cursor:not-allowed}
.scl-title{margin:0 30px 12px 0;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.scl-info{display:flex;flex-direction:column;gap:5px;margin:2px 0 4px}
.scl-infoRow{display:flex;gap:12px}
.scl-infoLabel{flex:0 0 66px;color:var(--dsw-alias-label-secondary)}
.scl-infoValue{flex:1;color:var(--dsw-alias-label-primary);word-break:break-all}
.scl-warn,.scl-error{margin:5px 0 0;word-break:break-all}
.scl-ok{margin:10px 0 0}
.scl-footer{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}
/* 0.8.8 的中性按钮体系：普通按钮为填充+描边，危险操作只在文字和边框上着色。 */
.scl-btn,.scl-miniBtn{display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit;transition:background-color .15s,border-color .15s,color .15s}
.scl-btn{min-width:76px;min-height:30px;padding:4px 14px;border-radius:7px;border-color:var(--dsw-alias-border-l2)}
.scl-miniBtn{min-width:56px;min-height:26px;padding:3px 10px;border-radius:6px;font-size:12px;background:var(--dsw-alias-bg-layer-3);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.scl-btn:hover:not(:disabled),.scl-miniBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.scl-btnDanger{background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-label-primary-foreground);border-color:var(--dsw-alias-state-error-primary)}
.scl-btnDanger:hover:not(:disabled){background:var(--dsw-alias-state-error-primary);opacity:.9}
.scl-dangerGhost{background:transparent;border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-state-error-primary)}
.scl-dangerGhost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2)}
.scl-btn:disabled,.scl-miniBtn:disabled{opacity:.5;cursor:not-allowed}
/* 侧栏底部：保持 0.8.8 的抬升按钮质感、归档图标与居中标题，不显示数量。 */
.scl-footerSlot{position:relative;width:auto;flex:1 1 auto;min-width:0;display:flex}
.scl-railOnly{flex:0 0 36px;width:36px}
.scl-footerBtn{flex:1 1 auto;min-width:0;min-height:38px;padding:8px 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:14px;font-weight:500;gap:8px;justify-content:center;align-items:center;text-align:center;display:flex;background:var(--dsw-alias-button-elevated-fill);color:var(--dsw-alias-label-primary);transition:background-color .15s,color .15s}
.scl-footerBtn:hover{background:var(--dsw-alias-button-floating-hover)}
[data-platform=darwin] .scl-footerBtn{background:var(--dsw-specific-sidebar-glass-fill)}
[data-platform=darwin] .scl-footerBtn:hover{background:var(--dsw-specific-sidebar-glass-hover)}
[data-platform=darwin] [data-ds-dark-theme] .scl-footerBtn{background:var(--dsw-specific-sidebar-glass-fill)}
[data-platform=darwin] [data-ds-dark-theme] .scl-footerBtn:hover{background:var(--dsw-specific-sidebar-glass-hover)}
.scl-footerBtnRail{flex:0 0 36px;width:36px;min-width:36px;min-height:36px;padding:0;justify-content:center}
.scl-railOnly .scl-footerBtn{background:transparent;border-color:transparent}
.scl-railOnly .scl-footerBtn:hover{background:var(--dsw-alias-interactive-bg-hover)}
[data-platform=darwin] .scl-railOnly .scl-footerBtn{background:var(--dsw-specific-sidebar-glass-collapsed-fill)}
[data-platform=darwin] .scl-railOnly .scl-footerBtn:hover{background:var(--dsw-specific-sidebar-glass-collapsed-hover)}
.scl-modalWide{width:640px;max-width:94vw;max-height:82vh;overflow:auto;border-radius:10px;padding:16px 18px;font-size:13px;line-height:18px;display:flex;flex-direction:column}
.scl-modalHeader{display:flex;align-items:flex-start;gap:10px;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.scl-headLeft{flex:1;min-width:0}
.scl-headTitle{margin:0;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.scl-headSub{font-size:12px;line-height:18px;margin-top:3px;color:var(--dsw-alias-label-secondary)}
.scl-controls{display:flex;gap:8px;margin:0 0 10px;flex-wrap:wrap;align-items:center}
.scl-searchGroup{display:flex;gap:8px;align-items:center;flex:1 1 200px;min-width:0}
.scl-filterGroup{display:flex;gap:8px;align-items:center;flex:0 0 auto;flex-wrap:nowrap}
.scl-input{flex:1 1 120px;min-width:0;height:28px;box-sizing:border-box;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-size:13px;text-overflow:ellipsis}
.scl-input::placeholder{color:var(--dsw-alias-label-tertiary)}
.scl-select{height:28px;max-width:220px;box-sizing:border-box;padding:0 6px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;text-overflow:ellipsis}
.scl-selectWorkspace{flex:0 0 200px;width:200px;min-width:200px;max-width:200px}
.scl-selectSort{flex:0 0 118px;width:118px;min-width:118px;max-width:118px}
.scl-check{display:flex;align-items:center;gap:4px;height:28px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;flex:0 0 auto}
.scl-check input,.scl-tRow input{accent-color:var(--dsw-alias-brand-primary)}
.scl-tList{flex:1;overflow:auto;display:flex;flex-direction:column;gap:6px;padding-right:2px;min-height:120px}
.scl-tRow{display:flex;gap:10px;align-items:center;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent}
.scl-tMain{flex:1;min-width:0}
.scl-tTitle{font-weight:600;color:var(--dsw-alias-label-primary);word-break:break-word;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.scl-tMeta{font-size:12px;line-height:18px;margin-top:3px;color:var(--dsw-alias-label-secondary);word-break:break-word}
.scl-tBadge{font-size:11px;font-weight:500;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.scl-tBtns{display:flex;flex-direction:row;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.scl-batchBar{display:flex;gap:8px;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.scl-spacer{flex:1}
.scl-tNotice{font-size:12px;line-height:18px;margin:0 0 8px;padding:8px 10px;border:1px solid transparent;border-radius:8px;display:flex;align-items:flex-start;gap:8px;word-break:break-word;color:var(--dsw-alias-label-primary)}
.scl-noticeSuccess{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 11%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 32%,transparent)}
.scl-noticeError{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 36%,transparent)}
.scl-statusIcon{flex:0 0 auto;font-weight:700}
.scl-noticeSuccess .scl-statusIcon{color:var(--dsw-alias-state-success-primary)}
.scl-noticeError .scl-statusIcon{color:var(--dsw-alias-state-error-primary)}
.scl-selectedCount{font-size:12px;color:var(--dsw-alias-label-secondary)}
.scl-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-size:13px;min-height:120px;text-align:center;color:var(--dsw-alias-label-secondary)}
.scl-sortBtn{height:28px;box-sizing:border-box;min-width:28px;padding:0 6px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);cursor:pointer;font-size:12px}
.scl-turn{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent}
.scl-turn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.scl-turnHead{display:flex;align-items:center;gap:10px;width:100%;padding:0;border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12px;text-align:left;flex-wrap:wrap}
.scl-turnBadge{padding:1px 8px;border-radius:999px;font-weight:600;font-size:11px;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 16%,transparent);color:var(--dsw-alias-state-done-primary)}
.scl-turnArrow{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}
.scl-collapsedRow{display:flex;gap:4px;align-items:baseline;min-width:0}
.scl-collapsedLabel{color:var(--dsw-alias-label-secondary)}
.scl-fade{flex:1;min-width:0;white-space:nowrap;overflow:hidden;-webkit-mask-image:linear-gradient(to right,currentColor 78%,transparent);mask-image:linear-gradient(to right,currentColor 78%,transparent)}
.scl-role{font-size:11px;font-weight:600;line-height:16px;margin-bottom:3px;color:var(--dsw-alias-label-secondary)}
.scl-md{white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}
/* 恢复 0.8.8 的无竖线正文：只保留问答角色配色，不加边框和左侧缩进。
 * 用官方 link/success token 与正文色混合：DSH rc.2 下浅色对比约 5.09 / 4.92，
 * 深色约 6.66 / 8.05，避免直接使用 success-primary 在浅色底上对比不足。 */
.scl-mdUser{color:color-mix(in srgb,var(--dsw-alias-link) 88%,var(--dsw-alias-label-primary))}
.scl-mdModel{color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 62%,var(--dsw-alias-label-primary))}
.scl-md pre{margin:6px 0;padding:8px 10px;border-radius:6px;overflow-x:auto;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 14%,transparent);white-space:pre;font-size:12px;line-height:17px}
.scl-md code{font-family:Consolas,"Courier New",monospace;font-size:12px;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 16%,transparent);padding:0 4px;border-radius:4px}
.scl-md pre code{background:transparent;padding:0}
.scl-mdMarker{color:var(--dsw-alias-label-secondary)}
.scl-mdQuote{margin:6px 0;padding:2px 10px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.scl-mdLink{text-decoration:underline;word-break:break-all}
.scl-btn:focus-visible,.scl-miniBtn:focus-visible,.scl-close:focus-visible,.scl-sortBtn:focus-visible,.scl-footerBtn:focus-visible,.scl-turnHead:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.scl-input:focus-visible,.scl-select:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}
.scl-check input:focus-visible,.scl-tRow input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.scl-btn,.scl-miniBtn,.scl-footerBtn{transition:none}}
`;

    function injectStyle() {
      try {
        if (document.getElementById("dsh-session-cleaner-style")) return () => {};
        const tag = document.createElement("style");
        tag.id = "dsh-session-cleaner-style";
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return () => { try { tag.remove(); } catch { /* ignore */ } };
      } catch { return () => {}; }
    }

    // ───────────────────────── 自绘 UI 基础件（不依赖 Client 内部组件） ─────────────────────────

    /** 与插件图标同源的线框垃圾桶，用于会话菜单的删除动作。 */
    function TrashIcon({ size = 16, className = undefined } = {}) {
      const px = Number.isFinite(size) ? size : 16;
      return h("svg", {
        className,
        width: px, height: px, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
        strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round",
        "aria-hidden": "true", focusable: "false"
      },
        h("path", { d: "M4 7h16" }),
        h("path", { d: "M9 7a3 3 0 0 1 6 0" }),
        h("path", { d: "M6 7l1.1 11.8A2 2 0 0 0 9.1 21h5.8a2 2 0 0 0 2-1.8L18 7" }),
        h("path", { d: "M10 11v6M14 11v6" })
      );
    }

    function focusablesIn(panel) {
      if (!panel || typeof panel.querySelectorAll !== "function") return [];
      return Array.from(panel.querySelectorAll(
        "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])"
      )).filter(element => !element.hasAttribute("hidden"));
    }

    // 弹窗栈：Escape 只关闭最上层，Tab 始终留在最上层内；即使焦点因
    // 按钮被禁用/所在行被移除而掉到 body，也由 window 捕获阶段拉回弹窗。
    const modalStack = [];
    function onModalEscape(event) {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229
        || event.defaultPrevented || modalStack.length === 0) return;
      const top = modalStack[modalStack.length - 1];
      event.preventDefault();
      event.stopPropagation();
      if (!top.isBusy()) top.requestClose();
    }
    function onModalTab(event) {
      if (event.key !== "Tab" || event.defaultPrevented || modalStack.length === 0) return;
      const top = modalStack[modalStack.length - 1];
      const panel = typeof top.panel === "function" ? top.panel() : null;
      if (!panel) return;
      const focusables = focusablesIn(panel);
      if (focusables.length === 0) {
        event.preventDefault();
        try { panel.focus({ preventScroll: true }); } catch { /* focus is best-effort */ }
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = typeof document !== "undefined" ? document.activeElement : null;
      const outside = active === null || active === panel || !panel.contains(active);
      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault();
        try { last.focus({ preventScroll: true }); } catch { /* focus is best-effort */ }
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        // 面板自身可接收焦点（例如回收站打开时不抢搜索框光标），
        // 此时 Tab 应进入弹窗的首个业务控件，而不是先落到右上角关闭按钮。
        const preferred = outside ? panel.querySelector("[data-autofocus]") : null;
        const target = preferred && focusables.includes(preferred) ? preferred : first;
        try { target.focus({ preventScroll: true }); } catch { /* focus is best-effort */ }
      }
    }

    /** 模态层的公共键盘语义：初始焦点、Tab 陷阱、Escape 关闭、焦点归还。 */
    function SclModal({ className, labelledBy, ariaLabel, onRequestClose, busy = false, useTheme, zIndex, initialFocus = "auto", children }) {
      const scheme = typeof useTheme === "function"
        ? useTheme(snapshot => snapshot?.active?.colorScheme)
        : undefined;
      const panelRef = useRef(null);
      const busyRef = useRef(busy);
      const closeRef = useRef(onRequestClose);
      busyRef.current = busy;
      closeRef.current = onRequestClose;
      useEffect(() => {
        const previous = typeof document !== "undefined" ? document.activeElement : null;
        const panel = panelRef.current;
        let cancelled = false;
        let timer;
        const focusInitial = () => {
          if (cancelled || !panel) return;
          // initialFocus: "panel" 只聚焦对话框容器：键盘仍可直接操作，
          // 但不会打开就进入输入框、显示光标或预选按钮。
          const target = initialFocus === "panel"
            ? panel
            : panel.querySelector("[data-autofocus]") ?? focusablesIn(panel)[0] ?? panel;
          try { target.focus({ preventScroll: true }); } catch { /* focus is best-effort */ }
        };
        // 某些宿主会把焦点留在刚卸载的触发器上，等本轮事件收尾后再聚焦一次。
        if (typeof setTimeout === "function") timer = setTimeout(focusInitial, 0);
        else focusInitial();
        const token = {
          isBusy: () => busyRef.current,
          requestClose: () => closeRef.current(),
          panel: () => panelRef.current
        };
        modalStack.push(token);
        if (modalStack.length === 1) {
          window.addEventListener("keydown", onModalEscape, true);
          window.addEventListener("keydown", onModalTab, true);
        }
        return () => {
          cancelled = true;
          if (timer !== undefined) clearTimeout(timer);
          const index = modalStack.lastIndexOf(token);
          if (index !== -1) modalStack.splice(index, 1);
          if (modalStack.length === 0) {
            window.removeEventListener("keydown", onModalEscape, true);
            window.removeEventListener("keydown", onModalTab, true);
          }
          try {
            if (previous && typeof previous.focus === "function") previous.focus({ preventScroll: true });
          } catch { /* previous element may have been removed */ }
        };
      }, []);
      return h("div", {
        className: "scl-layer",
        ...(zIndex === undefined ? {} : { style: { zIndex } }),
        "data-window-drag-exclude": "",
        "data-color-scheme": scheme,
        role: "presentation",
        onMouseDown: (event) => {
          if (event.target === event.currentTarget && !busy) onRequestClose();
        }
      },
        h("section", {
          ref: panelRef,
          className: "scl-panel" + (className ? " " + className : ""),
          role: "dialog", "aria-modal": "true", tabIndex: -1,
          "aria-busy": busy ? "true" : undefined,
          ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
          ...(ariaLabel ? { "aria-label": ariaLabel } : {})
        }, children)
      );
    }

    // live 会话二次确认：只有普通删除返回 session-active 后才出现。
    function ForceDeleteDialog({ t, useTheme }) {
      const request = useForceDeleteState();
      const [busy, setBusy] = useState(false);
      const busyRef = useRef(false);
      if (!request) return null;
      const close = () => forceDeleteStore.close(request.sessionId);
      const run = async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try { await performTrash(request.sessionId, t, { force: true }); }
        finally { busyRef.current = false; setBusy(false); }
      };
      return h(SclModal, {
        className: "scl-panelSmall", labelledBy: "scl-force-title", onRequestClose: close,
        busy, useTheme, zIndex: 11060
      },
        h("h3", { id: "scl-force-title", className: "scl-title" }, t("force.title")),
        h("div", { style: { whiteSpace: "pre-wrap" } }, t("force.message")),
        h("div", { className: "scl-footer" },
          h("button", {
            type: "button", className: "scl-btn", "data-autofocus": "", autoFocus: true,
            disabled: busy, onClick: close
          }, t("dialog.cancel")),
          h("button", {
            type: "button", className: "scl-btn scl-btnDanger",
            disabled: busy, onClick: run
          }, busy ? t("force.busy") : t("force.confirm"))
        )
      );
    }

    // ───────────────────────── 侧栏底部「会话回收站」按钮 + 面板 ─────────────────────────

    // 回收站弹窗开关：模块级 store。footer 按钮直接调 openTrashUi()（同模块），
    // 弹窗本体渲染在 shell.overlay 里、经注入的 use hook 读取开关——与
    // 「菜单项 → 确认框」完全同一套已验证机制（居中弹窗、×/Esc/点背景都能关）。
    let trashUiOpen = false;
    const trashUiListeners = new Set();
    const trashUiStore = {
      subscribe(listener) { trashUiListeners.add(listener); return () => trashUiListeners.delete(listener); },
      getSnapshot: () => trashUiOpen,
      open() { if (!trashUiOpen) { trashUiOpen = true; trashUiListeners.forEach(l => l()); } },
      close() { if (trashUiOpen) { trashUiOpen = false; trashUiListeners.forEach(l => l()); } }
    };
    const useTrashUiOpen = () => useSyncExternalStore(trashUiStore.subscribe, trashUiStore.getSnapshot, trashUiStore.getSnapshot);
    const openTrashUi = () => trashUiStore.open();
    const closeTrashUi = () => trashUiStore.close();

    /** 批量操作只作用于当前列表里仍可见的勾选项。 */
    function selectedVisibleIds(visibleItems, checked) {
      return visibleItems.filter(item => checked.has(item.id)).map(item => item.id);
    }

    /** 列表刷新后，若筛选中的工作区已没有条目，就回到“全部工作区”。 */
    function normalizeWorkspaceFilter(items, current) {
      if (!current) return "";
      return (items || []).some(item => item?.cwd === current) ? current : "";
    }

    /**
     * 固定宽度的工作区下拉里，长路径保留盘符和尾部目录，在中间省略；
     * 下拉自身的 title 提供完整路径。相较滚动文本，这种显示稳定且便于扫描。
     */
    function shortWorkspaceLabel(cwd, maxLength = 26) {
      if (typeof cwd !== "string" || cwd.length <= maxLength) return cwd;
      const separator = cwd.includes("\\") ? "\\" : "/";
      const rootMatch = cwd.match(/^(?:[A-Za-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/]|\/)/);
      const root = rootMatch ? rootMatch[0] : "";
      const parts = cwd.slice(root.length).split(/[\\/]+/).filter(Boolean);
      const ellipsis = "\u2026";
      if (parts.length > 1) {
        const prefix = (root || "") + ellipsis + separator;
        for (let keep = Math.min(2, parts.length - 1); keep >= 1; keep--) {
          const candidate = prefix + parts.slice(-keep).join(separator);
          if (candidate.length <= maxLength) return candidate;
        }
      }
      const chars = Array.from(cwd);
      const available = Math.max(2, maxLength - ellipsis.length);
      const head = Math.ceil(available * 0.35);
      const tail = available - head;
      return chars.slice(0, head).join("") + ellipsis + chars.slice(-tail).join("");
    }

    /** 区分“回收站真的为空”和“当前筛选没有结果”。 */
    function trashEmptyState({ items, keyword, workspaceFilter, searching, loadError, contentMatches }) {
      if (loadError) return "error";
      if (searching) return "searching";
      if (items.length === 0) return "empty";
      if (contentMatches !== null && keyword.trim() !== "") return "noMatches";
      if (keyword.trim() !== "" || workspaceFilter) return "noMatches";
      return "empty";
    }

    function TrashFooterAction(props) {
      const { t, openTrashUi: openPanel } = props;
      const wide = props.wide === true;
      const label = t("trash.title");
      return h("div", {
        className: "scl-footerSlot" + (wide ? "" : " scl-railOnly")
      },
        h("button", {
          type: "button",
          className: "scl-footerBtn" + (wide ? "" : " scl-footerBtnRail"),
          "aria-label": label,
          title: wide ? undefined : label,
          onClick: () => openPanel()
        },
          h(TrashIcon, { size: wide ? 16 : 18 }),
          wide ? h("span", null, label) : null
        )
      );
    }

    const footerInjected = () => ({ openTrashUi });

    function RecycleBinOverlay({ useTrashUiOpen, closeTrashUi, t, useTheme }) {
      const open = useTrashUiOpen();
      const [items, setItems] = useState(null);
      const [totalBytes, setTotalBytes] = useState(0);
      const [nextPurgeAt, setNextPurgeAt] = useState(null);
      const [keyword, setKeyword] = useState("");
      const [searchContent, setSearchContent] = useState(false);
      const [contentMatches, setContentMatches] = useState(null);
      const [searching, setSearching] = useState(false);
      const [workspaceFilter, setWorkspaceFilter] = useState("");
      const [sortKey, setSortKey] = useState("deletedAt");
      const [sortAsc, setSortAsc] = useState(false);
      const [checked, setChecked] = useState(() => new Set());
      const [notice, setNotice] = useState("");
      const [errorText, setErrorText] = useState("");
      const [contentError, setContentError] = useState("");
      const [loadError, setLoadError] = useState("");
      const [busy, setBusy] = useState(false);
      const [confirmState, setConfirmState] = useState(null);
      const [detail, setDetail] = useState(null);
      const [expandedTurns, setExpandedTurns] = useState(() => new Set());
      const busyRef = useRef(false);
      busyRef.current = busy;
      const searchRef = useRef(null);
      const wasBusyRef = useRef(false);
      const detailGate = useRef(null);
      if (detailGate.current === null) detailGate.current = createLatestRequest();

      // 行被移除/按钮被禁用时 Chromium 会把焦点掉到 body；操作结束后
      // 把键盘焦点稳定地放回搜索框，而不是让用户从页面顶部重新 Tab。
      useEffect(() => {
        if (wasBusyRef.current && !busy && typeof document !== "undefined"
          && (!document.activeElement || document.activeElement === document.body)) {
          try { searchRef.current?.focus({ preventScroll: true }); } catch { /* focus is best-effort */ }
        }
        wasBusyRef.current = busy;
      }, [busy]);

      useEffect(() => {
        detailGate.current.invalidate();
        if (!open) return;
        setDetail(null);
        setConfirmState(null);
        setNotice("");
        setErrorText("");
        setContentError("");
        setLoadError("");
        setChecked(new Set());
        setContentMatches(null);
        setSearching(false);
        setItems(null);
        let cancelled = false;
        callApi("/trash/list").then((r) => {
          if (cancelled) return;
          if (r && r.ok) {
            const list = r.result.items || [];
            setItems(list);
            setWorkspaceFilter((current) => normalizeWorkspaceFilter(list, current));
            setTotalBytes(r.result.totalBytes || 0);
            setNextPurgeAt(r.result.nextPurgeAt);
          } else {
            setLoadError(t("trash.loadFailed").replace("{message}", (r && r.error) || "list failed"));
          }
        }).catch((error) => {
          if (!cancelled) setLoadError(t("trash.loadFailed").replace("{message}", String(error)));
        });
        return () => { cancelled = true; };
      }, [open]);

      useEffect(() => {
        if (!notice) return;
        const id = setTimeout(() => setNotice(""), 3000);
        return () => clearTimeout(id);
      }, [notice]);

      const refreshList = async () => {
        try {
          const r = await callApi("/trash/list");
          if (r && r.ok) {
            const list = r.result.items || [];
            setItems(list);
            setWorkspaceFilter((current) => normalizeWorkspaceFilter(list, current));
            setTotalBytes(r.result.totalBytes || 0);
            setNextPurgeAt(r.result.nextPurgeAt);
            setLoadError("");
          } else {
            setLoadError(t("trash.loadFailed").replace("{message}", (r && r.error) || "list failed"));
          }
        } catch (error) {
          setLoadError(t("trash.loadFailed").replace("{message}", String(error)));
        }
        setChecked(new Set());
      };

      const workspaces = useMemo(() => {
        const set = new Map();
        for (const item of (items || [])) {
          if (typeof item.cwd === "string" && item.cwd !== "" && !set.has(item.cwd)) set.set(item.cwd, item.cwd);
        }
        return [...set.values()];
      }, [items]);

      const visibleItems = useMemo(() => {
        let list = items || [];
        if (workspaceFilter) list = list.filter(item => item.cwd === workspaceFilter);
        if (contentMatches !== null) {
          list = list.filter(item => contentMatches[item.id] !== undefined);
        } else if (keyword.trim() !== "") {
          const needle = keyword.trim().toLowerCase();
          list = list.filter(item =>
            (typeof item.title === "string" && item.title.toLowerCase().includes(needle)) ||
            (typeof item.cwd === "string" && item.cwd.toLowerCase().includes(needle)));
        }
        const direction = sortAsc ? 1 : -1;
        return [...list].sort((a, b) => {
          if (sortKey === "title") return String(a.title || "").localeCompare(String(b.title || "")) * direction;
          const va = Number(a[sortKey]) || 0;
          const vb = Number(b[sortKey]) || 0;
          return (va - vb) * direction;
        });
      }, [items, workspaceFilter, keyword, contentMatches, sortKey, sortAsc]);

      const selectedIds = useMemo(() => selectedVisibleIds(visibleItems, checked), [visibleItems, checked]);

      // 勾选“搜正文”后，输入关键词自动防抖搜索。
      useEffect(() => {
        if (!open) return;
        if (!searchContent) {
          setContentMatches(null);
          setSearching(false);
          setContentError("");
          return;
        }
        const kw = keyword.trim();
        if (kw === "") {
          setContentMatches(null);
          setSearching(false);
          setContentError("");
          return;
        }
        let cancelled = false;
        const timer = setTimeout(() => {
          setSearching(true);
          setContentError("");
          callApi("/trash/search", { keyword: kw }).then((r) => {
            if (cancelled) return;
            if (r && r.ok) setContentMatches(r.result.matches || {});
            else setContentError(t("trash.searchFailed").replace("{message}", (r && r.error) || "search failed"));
          }).catch((error) => {
            if (!cancelled) setContentError(t("trash.searchFailed").replace("{message}", String(error)));
          }).finally(() => {
            if (!cancelled) setSearching(false);
          });
        }, 350);
        return () => { cancelled = true; clearTimeout(timer); };
      }, [keyword, searchContent, open]);

      const clearFilters = () => {
        setKeyword("");
        setSearchContent(false);
        setContentMatches(null);
        setWorkspaceFilter("");
        setChecked(new Set());
        setContentError("");
        setErrorText("");
      };

      const doRestore = async (ids) => {
        if (ids.length === 0) return;
        setBusy(true);
        setErrorText("");
        setNotice("");
        let restoredCount = 0;
        let archivedCount = 0;
        let scheduleSkipped = 0;
        const failures = [];
        try {
          for (const id of ids) {
            try {
              const r = await callApi("/trash/restore", { sessionId: id });
              if (r && r.ok) {
                restoredCount++;
                if (r.result && r.result.archived === true) archivedCount++;
                scheduleSkipped += Number(r.result?.schedulesResumeSkipped) || 0;
                for (const child of r.result?.descendants ?? []) scheduleSkipped += Number(child.schedulesResumeSkipped) || 0;
              } else {
                failures.push({ id, message: (r && r.error) || "restore failed" });
              }
            } catch (error) {
              failures.push({ id, message: String(error) });
            }
          }
          if (failures.length > 0) setErrorText(restoreFailureText(failures, ids.length, t));
          if (restoredCount > 0) {
            const what = archivedCount === restoredCount ? t("trash.restoredArchived")
              : archivedCount > 0 ? t("trash.restoredMixed")
              : t("trash.restored");
            setNotice(what + (restoredCount > 1 ? " ×" + restoredCount : "")
              + (scheduleSkipped > 0 ? "；" + t("trash.restoreScheduleWarning").replace("{n}", String(scheduleSkipped)) : ""));
            await refreshList();
            await refreshSidebar();
          } else if (failures.length > 0) {
            // 失败可能来自“已被别处恢复/删除”的陈旧行；即使一项都没成功，
            // 也要重拉列表，避免把已经不在回收站的行继续显示出来。
            await refreshList();
          }
        } catch (error) {
          setErrorText(t("dialog.error").replace("{message}", String(error)));
        } finally {
          setBusy(false);
        }
      };

      const doPurge = async (ids) => {
        if (ids.length === 0) return;
        setBusy(true);
        setErrorText("");
        setNotice("");
        try {
          const r = await callApi("/trash/delete", { sessionIds: ids });
          if (r && r.ok) {
            const failure = purgeFailureOf(r.result, false, t);
            if (failure) {
              setErrorText(t("trash.partialFailure")
                .replace("{failed}", String(failure.count))
                .replace("{total}", String(failure.total))
                .replace("{details}", failure.details.join("；")));
            } else {
              setNotice(t("trash.purged"));
            }
            setConfirmState(null);
            await refreshList();
          } else {
            setErrorText(t("dialog.error").replace("{message}", (r && r.error) || "purge failed"));
          }
        } catch (error) {
          setErrorText(t("dialog.error").replace("{message}", String(error)));
        } finally {
          setBusy(false);
        }
      };

      const doEmpty = async () => {
        setBusy(true);
        setErrorText("");
        setNotice("");
        try {
          const r = await callApi("/trash/empty");
          if (r && r.ok) {
            const failure = purgeFailureOf(r.result, true, t);
            if (failure) {
              setErrorText(t("trash.partialFailure")
                .replace("{failed}", String(failure.count))
                .replace("{total}", String(failure.total))
                .replace("{details}", failure.details.join("；")));
            } else {
              setNotice(t("trash.emptyDone"));
            }
            setConfirmState(null);
            await refreshList();
          } else {
            setErrorText(t("dialog.error").replace("{message}", (r && r.error) || "empty failed"));
          }
        } catch (error) {
          setErrorText(t("dialog.error").replace("{message}", String(error)));
        } finally {
          setBusy(false);
        }
      };

      const toggleChecked = (id) => {
        setChecked((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id); else next.add(id);
          return next;
        });
      };

      const openDetail = async (id) => {
        const token = detailGate.current.begin();
        setDetail({ loading: true, id });
        setExpandedTurns(new Set());
        try {
          const r = await callApi("/trash/detail", { sessionId: id });
          if (!detailGate.current.isCurrent(token)) return;
          if (r && r.ok) setDetail({ loading: false, ...r.result });
          else {
            setErrorText(t("dialog.error").replace("{message}", (r && r.error) || "detail failed"));
            setDetail(null);
          }
        } catch (error) {
          if (!detailGate.current.isCurrent(token)) return;
          setErrorText(t("dialog.error").replace("{message}", String(error)));
          setDetail(null);
        }
      };

      const leaveDetail = () => {
        detailGate.current.invalidate();
        setDetail(null);
      };

      const closePanel = () => {
        detailGate.current.invalidate();
        setDetail(null);
        closeTrashUi();
      };

      const toggleSelectAllVisible = () => setChecked(visibleItems.length > 0 && visibleItems.every(i => checked.has(i.id)) ? new Set() : new Set(visibleItems.map(i => i.id)));

      if (!open) return null;

      if (detail) {
        const d = detail;
        return h(SclModal, {
          className: "scl-modalWide", labelledBy: "scl-detail-title",
          onRequestClose: leaveDetail, useTheme
        },
          h("div", { className: "scl-modalHeader" },
            h("button", {
              type: "button", className: "scl-miniBtn", disabled: busy, "data-autofocus": "", autoFocus: true,
              onClick: leaveDetail
            }, "← " + t("detail.back")),
            h("div", { className: "scl-headLeft" },
              h("h2", { id: "scl-detail-title", className: "scl-headTitle" }, t("detail.title")),
              h("div", { className: "scl-headSub" }, d.title || d.id)
            ),
            h("button", {
              type: "button", className: "scl-close",
              "aria-label": t("dialog.close"), title: t("dialog.close"),
              onClick: closePanel
            }, "\u00d7")
          ),
          d.loading
            ? h("div", { className: "scl-empty" }, t("detail.loading"))
            : [
                h("div", { key: "info", className: "scl-info", style: { margin: "0 0 10px" } },
                  [
                    typeof d.cwd === "string" && d.cwd ? ["info.cwd", d.cwd] : null,
                    Number.isFinite(d.turns) ? ["info.turns", d.turns + " " + t("unit.turns")] : null,
                    Number.isFinite(d.userMessages) ? ["info.userMessages", d.userMessages + " " + t("unit.messages")] : null,
                    Number.isFinite(d.toolCalls) ? ["info.toolCalls", d.toolCalls + " " + t("unit.calls")] : null,
                    ["info.size", formatBytes(d.bytes)],
                    Number.isFinite(d.deletedAt) ? ["trash.deletedAt", formatTime(d.deletedAt)] : null
                  ].filter(Boolean).map(([labelKey, value]) => h("div", { className: "scl-infoRow", key: labelKey },
                    h("span", { className: "scl-infoLabel" }, t(labelKey)),
                    h("span", { className: "scl-infoValue" }, value)
                  ))
                ),
                d.parseError ? h("div", { key: "perr", className: "scl-tNotice scl-noticeError", role: "alert" },
                  h("span", { className: "scl-statusIcon", "aria-hidden": "true" }, "!"),
                  h("span", null, t("dialog.error").replace("{message}", d.parseError))
                ) : null,
                h("div", { key: "qhead", style: { fontWeight: 600, margin: "0 0 6px" } }, t("detail.questions").replace("{n}", String((d.questions || []).length))),
                h("div", { key: "qlist", className: "scl-tList" },
                  (d.questions || []).length === 0
                    ? h("div", { className: "scl-empty" }, t("detail.noQuestions"))
                    : d.questions.map((q, i) => {
                        const expanded = expandedTurns.has(i);
                        const turnNumber = q.turn ?? i + 1;
                        const bodyId = "scl-turn-body-" + i;
                        const toggle = () => setExpandedTurns((prev) => {
                          const next = new Set(prev);
                          if (next.has(i)) next.delete(i); else next.add(i);
                          return next;
                        });
                        return h("div", { className: "scl-turn", key: i, onClick: toggle },
                          h("button", {
                            type: "button", className: "scl-turnHead", "aria-expanded": expanded, "aria-controls": bodyId,
                            title: t(expanded ? "detail.collapse" : "detail.expand").replace("{n}", String(turnNumber)),
                            onClick: (event) => { event.stopPropagation(); toggle(); }
                          },
                            h("span", { className: "scl-turnBadge" }, t("detail.turn").replace("{n}", String(turnNumber))),
                            h("span", { style: { color: "var(--dsw-alias-label-secondary)" } }, formatTime(q.time)),
                            h("span", { style: { color: "var(--dsw-alias-label-secondary)" } }, t("detail.tools").replace("{n}", String(q.toolCalls || 0))),
                            h("span", { className: "scl-turnArrow", "aria-hidden": "true" }, expanded ? "▾" : "▸")
                          ),
                          expanded
                            ? h("div", { id: bodyId, className: "scl-turnBody" },
                                h("div", { className: "scl-role" }, t("detail.you")),
                                h("div", { className: "scl-md scl-mdUser" }, q.question || "（无文本内容）"),
                                q.assistantReply ? [
                                  h("div", { key: "role", className: "scl-role", style: { marginTop: 8 } }, t("detail.assistant")),
                                  h("div", { key: "answer", className: "scl-md scl-mdModel" }, renderMarkdown(q.assistantReply))
                                ] : null
                              )
                            : h("div", { id: bodyId, className: "scl-collapsedRow" },
                                h("span", { className: "scl-collapsedLabel" }, t("detail.you") + ":"),
                                h("span", { className: "scl-fade scl-mdUser" }, q.question || "（无文本内容）")
                              )
                        );
                      })
                )
              ]
        );
      }

      let countText = "";
      if (items) {
        if (visibleItems.length !== items.length) {
          countText = t("trash.countFiltered")
            .replace("{shown}", String(visibleItems.length))
            .replace("{total}", String(items.length))
            .replace("{size}", formatBytes(totalBytes));
        } else {
          countText = t("trash.count")
            .replace("{n}", String(visibleItems.length))
            .replace("{size}", formatBytes(totalBytes));
        }
      }

      const emptyState = items === null
        ? (loadError ? "error" : "loading")
        : (visibleItems.length === 0
            ? trashEmptyState({ items, keyword, workspaceFilter, searching, loadError: "", contentMatches })
            : "list");
      const allVisibleSelected = visibleItems.length > 0 && visibleItems.every(item => checked.has(item.id));

      const retryButton = h("button", {
        type: "button", className: "scl-miniBtn",
        onClick: () => { setLoadError(""); void refreshList(); }
      }, t("trash.retry"));
      const workspaceTitle = workspaceFilter || t("trash.workspaceAll");
      const contentSearchHint = t("trash.searchContentHint");

      return h(React.Fragment, null,
        h(SclModal, {
          className: "scl-modalWide", labelledBy: "scl-trash-title",
          onRequestClose: closePanel, busy, useTheme, initialFocus: "panel"
        },
          h("div", { className: "scl-modalHeader" },
            h("div", { className: "scl-headLeft" },
              h("h2", { id: "scl-trash-title", className: "scl-headTitle" }, t("trash.title")),
              items ? h("div", { className: "scl-headSub" },
                countText + " · " + t("dialog.retention")
                + (typeof nextPurgeAt === "number" && Number.isFinite(nextPurgeAt)
                  ? " · " + t("trash.nextPurge").replace("{time}", formatTime(nextPurgeAt))
                  : "")) : null
            ),
            h("button", {
              type: "button", className: "scl-close",
              "aria-label": t("dialog.close"), title: t("dialog.close"),
              disabled: busy, onClick: closePanel
            }, "\u00d7")
          ),
          h("div", { className: "scl-controls" },
            h("div", { className: "scl-searchGroup" },
              h("input", {
                ref: searchRef,
                className: "scl-input", type: "search",
                placeholder: t("trash.search"), "aria-label": t("trash.searchLabel"), "data-autofocus": "",
                title: t("trash.search"),
                value: keyword,
                onChange: (e) => {
                  setKeyword(e.target.value);
                  setChecked(new Set());
                  setContentError("");
                  if (contentMatches !== null) setContentMatches(null);
                }
              }),
              h("label", { className: "scl-check", title: contentSearchHint },
                h("input", {
                  type: "checkbox", checked: searchContent, title: contentSearchHint,
                  onChange: (e) => {
                    setSearchContent(e.target.checked);
                    setChecked(new Set());
                    setContentError("");
                    if (!e.target.checked) setContentMatches(null);
                  }
                }),
                t("trash.searchContent")
              )
            ),
            h("div", { className: "scl-filterGroup" },
              h("select", {
                className: "scl-select scl-selectWorkspace", value: workspaceFilter,
                "aria-label": t("trash.workspaceFilterLabel"), title: workspaceTitle,
                onChange: (e) => { setWorkspaceFilter(e.target.value); setChecked(new Set()); }
              },
                h("option", { value: "" }, t("trash.workspaceAll")),
                workspaces.map((cwd) => h("option", { key: cwd, value: cwd, title: cwd }, shortWorkspaceLabel(cwd)))
              ),
              h("select", {
                className: "scl-select scl-selectSort", value: sortKey, "aria-label": t("trash.sortLabel"),
                onChange: (e) => setSortKey(e.target.value)
              },
                h("option", { value: "deletedAt" }, t("trash.sortDeleted")),
                h("option", { value: "title" }, t("trash.sortTitle")),
                h("option", { value: "bytes" }, t("trash.sortSize")),
                h("option", { value: "turns" }, t("trash.sortTurns"))
              ),
              h("button", {
                type: "button", className: "scl-sortBtn",
                title: t("sort.toggleLabel").replace("{direction}", sortAsc ? t("sort.asc") : t("sort.desc")),
                "aria-label": t("sort.toggleLabel").replace("{direction}", sortAsc ? t("sort.asc") : t("sort.desc")),
                onClick: () => setSortAsc(!sortAsc)
              }, sortAsc ? "↑" : "↓")
            )
          ),
          notice ? h("div", { className: "scl-tNotice scl-noticeSuccess", role: "status" },
            h("span", { className: "scl-statusIcon", "aria-hidden": "true" }, "✓"),
            h("span", null, notice)
          ) : null,
          errorText ? h("div", { className: "scl-tNotice scl-noticeError", role: "alert" },
            h("span", { className: "scl-statusIcon", "aria-hidden": "true" }, "!"),
            h("span", null, errorText)
          ) : null,
          contentError ? h("div", { className: "scl-tNotice scl-noticeError", role: "alert" },
            h("span", { className: "scl-statusIcon", "aria-hidden": "true" }, "!"),
            h("span", null, contentError)
          ) : null,
          loadError && items !== null ? h("div", { className: "scl-tNotice scl-noticeError", role: "alert" },
            h("span", { className: "scl-statusIcon", "aria-hidden": "true" }, "!"),
            h("span", { style: { flex: 1 } }, loadError),
            retryButton
          ) : null,
          emptyState === "loading"
            ? h("div", { className: "scl-empty" }, t("trash.loading"))
            : emptyState === "error"
              ? h("div", { className: "scl-empty", role: "alert" }, h("span", null, loadError), retryButton)
              : emptyState === "searching"
                ? h("div", { className: "scl-empty" }, t("trash.searching"))
                : emptyState === "noMatches"
                  ? h("div", { className: "scl-empty", role: "status" },
                      h("span", null, t("trash.noMatches")),
                      h("button", { type: "button", className: "scl-miniBtn", onClick: clearFilters }, t("trash.clearFilters"))
                    )
                  : emptyState === "empty"
                    ? h("div", { className: "scl-empty" }, t("trash.emptyState"))
                    : h("div", { className: "scl-tList" },
                        visibleItems.map((item) => {
                          const hits = contentMatches ? contentMatches[item.id] : undefined;
                          const metaBits = [];
                          if (typeof item.cwd === "string" && item.cwd) metaBits.push(item.cwd);
                          if (Number.isFinite(item.turns)) metaBits.push(item.turns + " " + t("unit.turns"));
                          if (Number.isFinite(item.bytes)) metaBits.push(formatBytes(item.bytes));
                          if (Number.isFinite(item.deletedAt)) metaBits.push(t("trash.deletedAt") + " " + formatTime(item.deletedAt));
                          const itemTitle = item.title || item.id;
                          return h("div", { className: "scl-tRow", key: item.id },
                            h("input", {
                              type: "checkbox", checked: checked.has(item.id),
                              "aria-label": t("trash.selectItem").replace("{title}", itemTitle),
                              onChange: () => toggleChecked(item.id)
                            }),
                            h("div", { className: "scl-tMain" },
                              h("div", { className: "scl-tTitle" },
                                itemTitle,
                                hits !== undefined ? h("span", { className: "scl-tBadge" }, t("trash.searchHit").replace("{n}", String(hits))) : null
                              ),
                              metaBits.length ? h("div", { className: "scl-tMeta" }, metaBits.join(" · ")) : null
                            ),
                            h("div", { className: "scl-tBtns" },
                              h("button", {
                                type: "button", className: "scl-miniBtn", disabled: busy,
                                "aria-label": t("trash.restoreOneLabel").replace("{title}", itemTitle),
                                onClick: () => doRestore([item.id])
                              }, t("trash.restoreOne")),
                              h("button", {
                                type: "button", className: "scl-miniBtn", disabled: busy,
                                "aria-label": t("trash.viewLogLabel").replace("{title}", itemTitle),
                                onClick: () => openDetail(item.id)
                              }, t("trash.viewLog"))
                            )
                          );
                        })
                      ),
          h("div", { className: "scl-batchBar" },
            h("button", {
              type: "button", className: "scl-miniBtn",
              disabled: !items || visibleItems.length === 0,
              onClick: toggleSelectAllVisible
            }, allVisibleSelected ? t("trash.deselectAll") : t("trash.selectAll")),
            selectedIds.length > 0 ? h("span", { className: "scl-selectedCount" }, t("trash.selected").replace("{n}", String(selectedIds.length))) : null,
            h("button", {
              type: "button", className: "scl-miniBtn",
              disabled: busy || selectedIds.length === 0,
              onClick: () => doRestore(selectedIds)
            }, t("trash.restoreSelected")),
            h("button", {
              type: "button", className: "scl-miniBtn scl-dangerGhost",
              disabled: busy || selectedIds.length === 0,
              onClick: () => setConfirmState({
                message: t("trash.confirmPurge").replace("{n}", String(selectedIds.length)),
                run: () => doPurge(selectedIds)
              })
            }, t("trash.purgeSelected")),
            h("div", { className: "scl-spacer" }),
            h("button", {
              type: "button", className: "scl-miniBtn scl-dangerGhost",
              disabled: busy || !items || items.length === 0,
              onClick: () => setConfirmState({
                message: t("trash.confirmEmpty").replace("{n}", String(items.length)),
                run: doEmpty
              })
            }, t("trash.emptyBin"))
          )
        ),
        confirmState ? h(SclModal, {
          className: "scl-panelSmall", labelledBy: "scl-confirm-title",
          onRequestClose: () => setConfirmState(null), busy, useTheme, zIndex: 11050
        },
          h("h3", { id: "scl-confirm-title", className: "scl-title" }, t("trash.confirmTitle")),
          h("div", null, confirmState.message),
          h("div", { className: "scl-footer" },
            h("button", {
              type: "button", className: "scl-btn", "data-autofocus": "", autoFocus: true,
              disabled: busy, onClick: () => setConfirmState(null)
            }, t("dialog.cancel")),
            h("button", {
              type: "button", className: "scl-btn scl-btnDanger",
              disabled: busy,
              onClick: () => { const run = confirmState.run; setConfirmState(null); run(); }
            }, t("trash.confirm"))
          )
        ) : null
      );
    }

    // ───────────────────────── 插件入口 ─────────────────────────

    function apply(ctx) {
      hostCtx = ctx;

      ctx.effect(() => injectStyle(), "session-cleaner: styles");
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "session-cleaner: dictionaries");
      // 清理在插件重载前由旧版本留下的“未分组”内存残留。
      ctx.effect(() => {
        if (typeof ctx.sessions?.refresh === "function") void Promise.resolve(ctx.sessions.refresh()).catch(() => {});
      }, "session-cleaner: refresh session baseline");
      const t = ctx.locale.bind(NS);

      ctx.slots.inject("contextMenu.icon", () => ctx.slots.register({
        name: "contextMenu.icon", key: TRASH_ICON_KEY
      }, TrashIcon));

      ctx.effect(() => ctx.contextMenus.register({
        id: "session-cleaner.delete", target: "session", order: 500,
        resolve: (target) => [{
          id: "delete",
          label: t("menu.delete"),
          icon: { key: TRASH_ICON_KEY },
          danger: true,
          failureLabel: t("toast.trashActionFailed"),
          run: () => performTrash(target.sessionId, t)
        }]
      }), "session-cleaner: delete menu action");

      ctx.slots.inject("sidebar.footer.action", function* () {
        yield ctx.slots.register({
          name: "sidebar.footer.action",
          id: "session-cleaner-trash",
          order: 30, // 侧栏底部，Settings 之上
          locale: NS,
          inject: footerInjected
        }, TrashFooterAction);
      });

      ctx.slots.inject("shell.overlay", function* () {
        yield ctx.slots.register({
          name: "shell.overlay",
          id: "session-cleaner-force-delete",
          locale: NS,
          inject: () => ({})
        }, ForceDeleteDialog);
        yield ctx.slots.register({
          name: "shell.overlay",
          id: "session-cleaner-trash-ui",
          locale: NS,
          inject: () => ({ useTrashUiOpen, closeTrashUi })
        }, RecycleBinOverlay);
      });
    }

    const inject = ["slots", "locale", "sessions", "theme", "contextMenus"];

    exports.apply = apply;
    exports.__shortWorkspaceLabel = shortWorkspaceLabel;
    exports.inject = inject;
    return module.exports;
  }
});
