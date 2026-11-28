var UI = (function() {
    var toastTimer = null;

    function toast(msg, type) {
        type = type || 'info';
        var container = document.getElementById('toast-container');
        if (!container) return;
        var el = document.createElement('div');
        el.className = 'toast toast-' + type;
        el.textContent = msg;
        container.appendChild(el);
        setTimeout(function() {
            el.remove();
        }, 2500);
    }

    var confirmCallbacks = null;
    function confirm(title, message, onOk, onCancel) {
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message || '';
        document.getElementById('confirm-modal').classList.remove('hidden');
        confirmCallbacks = { ok: onOk, cancel: onCancel };
    }
    function closeConfirm() {
        document.getElementById('confirm-modal').classList.add('hidden');
        confirmCallbacks = null;
    }
    function bindConfirmModal() {
        var cancelBtn = document.getElementById('confirm-cancel');
        var okBtn = document.getElementById('confirm-ok');
        if (cancelBtn) cancelBtn.onclick = function() {
            if (confirmCallbacks && confirmCallbacks.cancel) confirmCallbacks.cancel();
            closeConfirm();
        };
        if (okBtn) okBtn.onclick = function() {
            if (confirmCallbacks && confirmCallbacks.ok) confirmCallbacks.ok();
            closeConfirm();
        };
    }

    function showPage(pageId) {
        var pages = document.querySelectorAll('.page');
        pages.forEach(function(p) {
            if (p.id === pageId) {
                p.classList.add('active');
            } else {
                p.classList.remove('active');
            }
        });
    }

    function switchTab(pageId) {
        var tabs = document.querySelectorAll('.nav-item');
        tabs.forEach(function(t) {
            t.classList.toggle('active', t.dataset.page === pageId);
        });
        var pages = document.querySelectorAll('.page');
        pages.forEach(function(p) {
            p.classList.remove('active');
        });
        var target = document.getElementById('page-' + pageId);
        if (!target) target = document.getElementById(pageId);
        if (target) target.classList.add('active');
        var nav = document.getElementById('bottom-nav');
        if (nav) nav.classList.remove('hidden');
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        var btns = document.querySelectorAll('.theme-btn');
        btns.forEach(function(b) {
            b.classList.toggle('active', b.dataset.theme === theme);
        });
    }

    function formatDate(ts) {
        if (!ts) return '';
        var d = new Date(ts);
        var pad = function(n) { return n < 10 ? '0' + n : n; };
        return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate());
    }

    function formatDateTime(ts) {
        if (!ts) return '';
        var d = new Date(ts);
        var pad = function(n) { return n < 10 ? '0' + n : n; };
        return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function empty(msg) {
        var div = document.createElement('div');
        div.className = 'house-empty';
        div.textContent = msg || '暂无数据';
        return div;
    }

    function genId(prefix) {
        return (prefix || 'h_') + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6);
    }

    return {
        toast: toast,
        confirm: confirm,
        closeConfirm: closeConfirm,
        bindConfirmModal: bindConfirmModal,
        showPage: showPage,
        switchTab: switchTab,
        applyTheme: applyTheme,
        formatDate: formatDate,
        formatDateTime: formatDateTime,
        empty: empty,
        genId: genId
    };
})();