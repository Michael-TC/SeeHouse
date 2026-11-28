window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    var _toastTimer = null;
    var _confirmResolve = null;

    ns.ui = {
        toast: function(msg, type) {
            type = type || 'info';
            var container = document.getElementById('toast-container');
            if (!container) return;
            var div = document.createElement('div');
            div.className = 'toast toast-' + type;
            div.textContent = msg;
            container.appendChild(div);
            if (_toastTimer) clearTimeout(_toastTimer);
            _toastTimer = setTimeout(function() {
                div.remove();
            }, 2500);
        },

        applyTheme: function(theme) {
            document.documentElement.setAttribute('data-theme', theme);
        },

        switchTab: function(tabName) {
            var tabs = document.querySelectorAll('.bottom-nav .nav-item');
            tabs.forEach(function(t) {
                t.classList.toggle('active', t.dataset.tab === tabName);
            });
            ['houses', 'checklist', 'settings'].forEach(function(p) {
                var el = document.getElementById('page-' + p);
                if (el) el.classList.toggle('active', p === tabName);
            });
        },

        goPage: function(pageId) {
            document.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
            var target = document.getElementById(pageId);
            if (target) target.classList.add('active');
        },

        confirm: function(message, title) {
            title = title || '提示';
            return new Promise(function(resolve) {
                var overlay = document.createElement('div');
                overlay.className = 'modal-overlay';
                overlay.style.position = 'fixed';
                overlay.innerHTML =
                    '<div class="modal-content" style="max-width:320px">' +
                    '<div class="modal-title">' + title + '</div>' +
                    '<div style="text-align:center;color:var(--text-secondary);margin-bottom:var(--spacing-xl);font-size:var(--font-md)">' + message + '</div>' +
                    '<div class="modal-actions">' +
                    '<button class="btn btn-secondary" data-btn="cancel">取消</button>' +
                    '<button class="btn btn-danger" data-btn="ok">确定</button>' +
                    '</div></div>';
                document.body.appendChild(overlay);
                overlay.addEventListener('click', function(e) {
                    var btn = e.target.getAttribute('data-btn');
                    if (btn === 'ok') { resolve(true); overlay.remove(); }
                    else if (btn === 'cancel') { resolve(false); overlay.remove(); }
                });
            });
        },

        fmtDate: function(ts) {
            if (!ts) return '-';
            var d = new Date(ts);
            var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
            return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                   ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        },

        fmtDateTimeLocal: function(ts) {
            if (!ts) return '';
            var d = new Date(ts);
            var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
            return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                   'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        },

        statusLabel: {
            todo: '待看',
            done: '已看',
            intention: '意向',
            decided: '已定',
            abandon: '放弃'
        }
    };
})(window.SeeHouse);