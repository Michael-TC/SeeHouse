(function() {
    var currentHouseId = null;
    var currentNoteId = null;
    var currentNoteContent = '';
    var noteEditFromDetail = false;
    var notesAutoSaveTimer = null;
    var defaultRatings = ['采光', '噪音', '通勤', '装修', '户型'];
    var defaultChecklist = ['采光通风', '南北通透', '电梯情况', '周边配套', '交通便利', '房屋装修', '墙面地面', '水电设施'];
    var detailedChecklist = ['产权情况', '抵押查封', '物业费用', '噪音情况', '停车位', '周边规划', '房屋年限', '邻里环境'];
    var MAX_VIDEO_MB = 100;
    var MAX_VIDEO_BYTES = MAX_VIDEO_MB * 1024 * 1024;
    var isBasicEditing = false;
    var BASIC_FIELDS = [
        { key: 'name', label: '名称', placeholder: '请输入小区或房源名称' },
        { key: 'address', label: '地址', placeholder: '详细地址' },
        { key: 'type', label: '户型', placeholder: '如：3室2厅' },
        { key: 'area', label: '面积', placeholder: '如：89', unit: ' ㎡', inputType: 'number' },
        { key: 'price', label: '价格', placeholder: '如：280', unit: ' 万', inputType: 'number' },
        { key: 'floor', label: '楼层', placeholder: '如：6/18' },
        { key: 'decoration', label: '装修', placeholder: '如：精装' }
    ];

    function loadSettings() {
        DB.getSetting('theme').then(function(theme) {
            UI.applyTheme(theme || 'light');
        });
        ['basic', 'detail', 'backup1', 'backup2'].forEach(function(key) {
            var conf = CHECKLIST_CONF[key];
            DB.getSetting(conf.settingKey).then(function(items) {
                if (!items) {
                    items = CHECKLIST_SEED[key].map(function(t) { return { id: UI.genId('c_'), text: t, state: null }; });
                    DB.setSetting(conf.settingKey, items);
                }
                renderChecklistTemplate(items, conf);
            });
        });
        DB.getSetting('defaultRatings').then(function(items) {
            if (!items) {
                items = defaultRatings.map(function(t) { return { id: UI.genId('r_'), name: t, value: 0 }; });
                DB.setSetting('defaultRatings', items);
            }
            renderRatingTemplate(items);
        });
    }

    function formatField(value, unit) {
        if (value == null || String(value).trim() === '') return '--';
        return String(value).trim() + (unit || '');
    }

    function updateHouseListFade() {
        var listEl = document.getElementById('house-list');
        if (!listEl) return;
        var scrollTop = listEl.scrollTop;
        var maxScroll = listEl.scrollHeight - listEl.clientHeight;
        listEl.classList.toggle('fade-top', scrollTop > 4);
        listEl.classList.toggle('fade-bottom', maxScroll > 4 && scrollTop < maxScroll - 4);
    }

    function updateNoteListFade() {
        var listEl = document.getElementById('note-list');
        if (!listEl) return;
        var scrollTop = listEl.scrollTop;
        var maxScroll = listEl.scrollHeight - listEl.clientHeight;
        listEl.classList.toggle('fade-top', scrollTop > 4);
        listEl.classList.toggle('fade-bottom', maxScroll > 4 && scrollTop < maxScroll - 4);
    }

    var pendingScrollTop = null;

    var houseBatchMode = false;
    var selectedHouseIds = [];

    var SORT_MODE = 'created';

    function applyHouseSort(houses) {
        if (SORT_MODE === 'updated') {
            houses.sort(function(a, b) {
                return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
            });
        } else if (SORT_MODE === 'rating') {
            houses.sort(function(a, b) {
                var ra = getRatingTotal(a);
                var rb = getRatingTotal(b);
                if (rb !== ra) return rb - ra;
                return (b.createdAt || 0) - (a.createdAt || 0);
            });
        } else {
            houses.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        }
        return houses;
    }

    var houseListRenderToken = 0;

    function bindHouseSortMenu() {
        var btn = document.getElementById('btn-house-sort');
        var menu = document.getElementById('house-sort-menu');
        if (!btn || !menu) return;

        function closeMenu() { menu.classList.add('hidden'); }
        function openMenu() { menu.classList.remove('hidden'); }

        btn.onclick = function(e) {
            e.stopPropagation();
            if (menu.classList.contains('hidden')) openMenu();
            else closeMenu();
        };

        menu.querySelectorAll('.sort-option').forEach(function(opt) {
            opt.onclick = function(e) {
                e.stopPropagation();
                SORT_MODE = opt.dataset.sort;
                menu.querySelectorAll('.sort-option').forEach(function(o) {
                    o.classList.toggle('active', o === opt);
                });
                closeMenu();
                renderHouseList();
            };
        });

        document.addEventListener('click', function() {
            if (!menu.classList.contains('hidden')) closeMenu();
        });
        menu.addEventListener('click', function(e) { e.stopPropagation(); });
    }

    function buildHouseCard(h) {
        var card = document.createElement('div');
        card.className = 'house-card';

        var fields = [
            { label: '装修', value: formatField(h.decoration) },
            { label: '户型', value: formatField(h.type), span: 2 },
            { label: '楼层', value: formatField(h.floor) },
            { label: '面积', value: formatField(h.area, '㎡') },
            { label: '价格', value: formatField(h.price, '万') }
        ];
        var fieldsHtml = '';
        fields.forEach(function(f) {
            fieldsHtml += '<div class="house-card-field' + (f.span ? ' house-card-field--span2' : '') + '">' +
                '<span class="house-card-field-label">' + f.label + '：</span>' +
                '<span class="house-card-field-value">' + f.value + '</span>' +
            '</div>';
        });

        var addressVal = formatField(h.address);
        var addressEmpty = addressVal === '--';
        var statusVal = (h.status && String(h.status).trim()) ? String(h.status).trim() : '--';
        var statusEmpty = statusVal === '--';
        var ratingTotal = getRatingTotal(h);

        card.innerHTML =
            '<div class="house-card-main">' +
                '<div class="house-card-thumb"><i class="ri-home-smile-line"></i></div>' +
                '<div class="house-card-body">' +
                    '<div class="house-card-name-row">' +
                        '<div class="house-card-name">' + (h.name || '未命名房源') + '</div>' +
                        '<i class="ri-arrow-right-s-line house-card-arrow"></i>' +
                    '</div>' +
                    '<div class="house-card-address">' +
                        '<span class="house-card-address-label">地址：</span>' +
                        '<span class="house-card-address-value' + (addressEmpty ? ' is-empty' : '') + '">' + addressVal + '</span>' +
                    '</div>' +
                    '<div class="house-card-fields">' + fieldsHtml + '</div>' +
                    '<div class="house-card-status">' +
                        '<div class="house-card-rating">' +
                            '<span class="house-card-rating-label">评分：</span>' +
                            '<span class="house-card-rating-value">' + ratingTotal + '</span>' +
                        '</div>' +
                        '<div class="house-card-status-field">' +
                            '<span class="house-card-status-label">状态：</span>' +
                            '<span class="house-card-status-value' + (statusEmpty ? ' is-empty' : '') + '">' + statusVal + '</span>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>' +
            '<div class="house-card-times">' +
                '<span>创建 ' + UI.formatDateTime(h.createdAt) + '</span>' +
                '<span>修改 ' + UI.formatDateTime(h.updatedAt || h.createdAt) + '</span>' +
            '</div>';

        if (houseBatchMode) {
            card.classList.add('house-card--selectable');
            if (selectedHouseIds.indexOf(h.id) !== -1) card.classList.add('house-card--selected');
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.className = 'checklist-item-cb house-card-cb';
            cb.dataset.houseId = h.id;
            cb.checked = selectedHouseIds.indexOf(h.id) !== -1;
            cb.onchange = function() {
                if (cb.checked) {
                    if (selectedHouseIds.indexOf(h.id) === -1) selectedHouseIds.push(h.id);
                } else {
                    selectedHouseIds = selectedHouseIds.filter(function(x) { return x !== h.id; });
                }
                card.classList.toggle('house-card--selected', cb.checked);
                updateHouseBatchBar();
            };
            var mainRow = card.querySelector('.house-card-main');
            if (mainRow) mainRow.insertBefore(cb, mainRow.firstChild);
            card.onclick = function(e) {
                if (e.target === cb) return;
                cb.checked = !cb.checked;
                cb.onchange();
            };
        } else {
            card.onclick = function() { openHouseDetail(h.id); };
        }
        return card;
    }

    function updateHouseBatchBar() {
        var bar = document.getElementById('house-batch-bar');
        if (!bar) return;
        bar.classList.toggle('hidden', !houseBatchMode);
        if (!houseBatchMode) return;
        var delBtn = document.getElementById('btn-house-batch-del');
        if (delBtn) {
            delBtn.disabled = selectedHouseIds.length === 0;
            delBtn.innerHTML = '<i class="ri-delete-bin-line"></i> 删除所选' + (selectedHouseIds.length ? ' (' + selectedHouseIds.length + ')' : '');
        }
        var allCb = document.getElementById('house-batch-all');
        if (allCb) {
            var cards = document.querySelectorAll('.house-card-cb');
            var total = cards.length;
            var checked = 0;
            cards.forEach(function(c) { if (c.checked) checked++; });
            allCb.checked = total > 0 && checked === total;
            allCb.indeterminate = checked > 0 && checked < total;
        }
    }

    function setHouseBatchMode(on) {
        houseBatchMode = !!on;
        selectedHouseIds = [];
        renderHouseList();
    }

    function deleteSelectedHouses() {
        if (selectedHouseIds.length === 0) return;
        var count = selectedHouseIds.length;
        UI.confirm('删除房源', '确定删除选中的 ' + count + ' 个房源？所有照片、视频和清单都会删除，无法恢复。', function() {
            var ids = selectedHouseIds.slice();
            Promise.all(ids.map(function(id) { return DB.deleteHouse(id); })).then(function() {
                UI.toast('已删除 ' + count + ' 个房源', 'success');
                selectedHouseIds = [];
                if (ids.indexOf(currentHouseId) !== -1) currentHouseId = null;
                renderHouseList();
            }).catch(function() {
                UI.toast('删除失败', 'error');
            });
        });
    }

    function renderHouseList() {
        var listEl = document.getElementById('house-list');
        var keyword = document.getElementById('input-home-search').value.trim().toLowerCase();
        var restoreTop = pendingScrollTop;
        pendingScrollTop = null;
        var token = ++houseListRenderToken;
        Promise.all([DB.getAllHouses(), DB.getFirstPhotoMap()]).then(function(res) {
            if (token !== houseListRenderToken) return;
            var houses = res[0] || [];
            var photoMap = res[1] || {};
            applyHouseSort(houses);
            if (keyword) {
                houses = houses.filter(function(h) {
                    return (h.name || '').toLowerCase().indexOf(keyword) !== -1 ||
                           (h.address || '').toLowerCase().indexOf(keyword) !== -1;
                });
            }
            listEl.innerHTML = '';
            if (houses.length === 0) {
                listEl.appendChild(UI.empty(keyword ? '没有匹配的房源' : '还没有房源，点击右上角添加'));
                updateHouseListFade();
                updateHouseBatchBar();
                return;
            }
            houses.forEach(function(h) {
                var card = buildHouseCard(h);
                listEl.appendChild(card);
                var photo = photoMap[h.id];
                if (photo && photo.data) {
                    var thumbBox = card.querySelector('.house-card-thumb');
                    if (thumbBox) {
                        thumbBox.style.backgroundImage = "url('" + photo.data + "')";
                        thumbBox.innerHTML = '';
                    }
                }
            });
            if (restoreTop != null) listEl.scrollTop = restoreTop;
            updateHouseListFade();
            updateHouseBatchBar();
        }).catch(function() {
            if (token !== houseListRenderToken) return;
            UI.toast('房源列表加载失败', 'error');
        });
    }

    var CHECKLIST_CONF = {
        basic: { settingKey: 'defaultChecklist', listId: 'default-checklist', toolbarId: 'default-checklist-toolbar', tabId: 'cl-tab-basic', houseListId: 'house-checklist', houseTabId: 'house-cl-tab-basic', statsId: 'house-cl-stats-basic' },
        detail: { settingKey: 'detailedChecklist', listId: 'detail-checklist', toolbarId: 'detail-checklist-toolbar', tabId: 'cl-tab-detail', houseListId: 'house-checklist-detail', houseTabId: 'house-cl-tab-detail', statsId: 'house-cl-stats-detail' },
        backup1: { settingKey: 'backupChecklist1', listId: 'backup1-checklist', toolbarId: 'backup1-checklist-toolbar', tabId: 'cl-tab-backup1', houseListId: 'house-checklist-backup1', houseTabId: 'house-cl-tab-backup1', statsId: 'house-cl-stats-backup1' },
        backup2: { settingKey: 'backupChecklist2', listId: 'backup2-checklist', toolbarId: 'backup2-checklist-toolbar', tabId: 'cl-tab-backup2', houseListId: 'house-checklist-backup2', houseTabId: 'house-cl-tab-backup2', statsId: 'house-cl-stats-backup2' }
    };

    var CHECKLIST_SEED = {
        basic: defaultChecklist,
        detail: detailedChecklist,
        backup1: [],
        backup2: []
    };

    function getConfBySettingKey(settingKey) {
        for (var k in CHECKLIST_CONF) {
            if (CHECKLIST_CONF[k].settingKey === settingKey) return CHECKLIST_CONF[k];
        }
        return CHECKLIST_CONF.basic;
    }

    function getChecklistRenderer(settingKey) {
        var conf = getConfBySettingKey(settingKey);
        return function(items) { renderChecklistTemplate(items, conf); };
    }

    function renderChecklistTemplate(items, conf) {
        items = items || [];
        var container = document.getElementById(conf.listId);
        if (!container) return;
        container.innerHTML = '';
        if (items.length === 0) {
            container.innerHTML = '<div class="checklist-empty">暂无清单项，可在上方粘贴文本生成</div>';
        }
        items.forEach(function(item) {
            container.appendChild(createChecklistRow(item, true, null, conf));
        });
        updateChecklistToolbar(container);
    }

    function copyTextToClipboard(text) {
        return new Promise(function(resolve, reject) {
            function fallbackCopy() {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.top = '0';
                ta.style.left = '0';
                ta.style.width = '1px';
                ta.style.height = '1px';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                if (ta.setSelectionRange) {
                    try { ta.setSelectionRange(0, text.length); } catch (e) {}
                }
                var ok = false;
                try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
                document.body.removeChild(ta);
                if (ok) resolve(true);
                else reject(new Error('copy-failed'));
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function() { resolve(true); }, function() { fallbackCopy(); });
            } else {
                fallbackCopy();
            }
        });
    }

    function copyNoteText(text, btn) {
        var t = (text || '').trim();
        if (!t) { UI.toast('没有可复制的内容', 'error'); return; }
        var oldHtml = btn ? btn.innerHTML : '';
        copyTextToClipboard(text).then(function() {
            UI.toast('已复制到剪贴板', 'success');
            if (btn) {
                btn.innerHTML = '<i class="ri-check-line"></i>';
                setTimeout(function() { btn.innerHTML = oldHtml; }, 1500);
            }
        }).catch(function() {
            UI.toast('复制失败，请长按选择复制', 'error');
        });
    }

    function getItemTexts(container) {
        var out = [];
        if (!container) return out;
        var spans = container.querySelectorAll('.checklist-item-text');
        for (var i = 0; i < spans.length; i++) {
            var t = (spans[i].textContent || '').trim();
            if (t) out.push(t);
        }
        return out;
    }

    function copyItemsText(lines, btn) {
        lines = lines || [];
        if (lines.length === 0) { UI.toast('没有可复制的条目', 'error'); return; }
        var oldHtml = btn.innerHTML;
        copyTextToClipboard(lines.join('\n')).then(function() {
            UI.toast('已复制 ' + lines.length + ' 条', 'success');
            btn.innerHTML = '<i class="ri-check-line"></i> 已复制';
            setTimeout(function() { btn.innerHTML = oldHtml; }, 1500);
        }).catch(function() {
            UI.toast('复制失败，请长按选择复制', 'error');
        });
    }

    function updateChecklistToolbar(itemsContainer) {
        if (!itemsContainer) return;
        var toolbar = itemsContainer.previousElementSibling;
        if (!toolbar || !toolbar.classList.contains('checklist-toolbar')) return;
        var cbs = itemsContainer.querySelectorAll('.checklist-item-cb');
        var allCb = toolbar.querySelector('.checklist-all-cb');
        var delBtn = toolbar.querySelector('.checklist-batch-del');
        var checked = 0;
        for (var i = 0; i < cbs.length; i++) if (cbs[i].checked) checked++;
        allCb.checked = cbs.length > 0 && checked === cbs.length;
        allCb.indeterminate = checked > 0 && checked < cbs.length;
        delBtn.disabled = checked === 0;
        toolbar.style.display = cbs.length > 0 ? '' : 'none';
    }

    function bindChecklistToolbar(conf) {
        var toolbar = document.getElementById(conf.toolbarId);
        if (!toolbar) return;
        var itemsContainer = document.getElementById(conf.listId);
        var allCb = toolbar.querySelector('.checklist-all-cb');
        var delBtn = toolbar.querySelector('.checklist-batch-del');
        var renderer = getChecklistRenderer(conf.settingKey);
        var copyBtn = toolbar.querySelector('.checklist-copy-all');
        if (copyBtn) {
            copyBtn.onclick = function() {
                copyItemsText(getItemTexts(itemsContainer), copyBtn);
            };
        }

        allCb.onchange = function() {
            var cbs = itemsContainer.querySelectorAll('.checklist-item-cb');
            for (var i = 0; i < cbs.length; i++) cbs[i].checked = allCb.checked;
            updateChecklistToolbar(itemsContainer);
        };

        delBtn.onclick = function() {
            var cbs = itemsContainer.querySelectorAll('.checklist-item-cb');
            var ids = [];
            for (var i = 0; i < cbs.length; i++) {
                if (cbs[i].checked) ids.push(cbs[i].closest('.checklist-item').dataset.id);
            }
            if (ids.length === 0) return;
            UI.confirm('删除', '确定删除选中的 ' + ids.length + ' 项？所有房源的对应项都会同步删除。', function() {
                DB.getSetting(conf.settingKey).then(function(items) {
                    items = (items || []).filter(function(it) { return ids.indexOf(it.id) === -1; });
                    pruneHouseChecklistKeys(ids);
                    DB.setSetting(conf.settingKey, items);
                    renderer(items);
                    refreshHouseDetailSections();
                });
            });
        };
    }

    function bindChecklistPaste(inputId, btnId, conf) {
        var input = document.getElementById(inputId);
        var btn = document.getElementById(btnId);
        if (!input || !btn) return;
        var renderer = getChecklistRenderer(conf.settingKey);
        btn.onclick = function() {
            var text = input.value;
            if (!text.trim()) { UI.toast('请先粘贴内容', 'error'); return; }
            var lines = text.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(function(l) { return l; });
            if (lines.length === 0) { UI.toast('请先粘贴内容', 'error'); return; }
            DB.getSetting(conf.settingKey).then(function(items) {
                items = items || [];
                lines.forEach(function(t) {
                    items.push({ id: UI.genId('c_'), text: t, state: null });
                });
                DB.setSetting(conf.settingKey, items);
                input.value = '';
                renderer(items);
                refreshHouseDetailSections();
                UI.toast('已添加 ' + lines.length + ' 项', 'success');
            });
        };
    }

    function bindChecklistAdd(inputId, btnId, conf) {
        var input = document.getElementById(inputId);
        var btn = document.getElementById(btnId);
        if (!input || !btn) return;
        var renderer = getChecklistRenderer(conf.settingKey);
        btn.onclick = function() {
            var text = input.value.trim();
            if (!text) return;
            DB.getSetting(conf.settingKey).then(function(items) {
                items = items || [];
                items.push({ id: UI.genId('c_'), text: text, state: null });
                DB.setSetting(conf.settingKey, items);
                input.value = '';
                renderer(items);
                refreshHouseDetailSections();
            });
        };
        input.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') btn.click();
        });
    }

    function renderRatingTemplate(items) {
        items = items || [];
        var container = document.getElementById('default-ratings');
        if (!container) return;
        container.innerHTML = '';
        if (items.length === 0) {
            container.innerHTML = '<div class="checklist-empty">暂无评分项，可在上方粘贴文本生成</div>';
        }
        items.forEach(function(item) {
            container.appendChild(createRatingRow(item, items));
        });
        updateChecklistToolbar(container);
    }

    function createRatingRow(item, items) {
        var row = document.createElement('div');
        row.className = 'checklist-item';
        row.dataset.id = item.id;

        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'checklist-item-cb';
        cb.onchange = function() { updateChecklistToolbar(row.parentNode); };
        row.appendChild(cb);

        var textSpan = document.createElement('span');
        textSpan.className = 'checklist-item-text';
        textSpan.textContent = item.name;
        textSpan.ondblclick = function() { startEditRating(textSpan, item, items); };
        row.appendChild(textSpan);

        var editBtn = document.createElement('button');
        editBtn.className = 'checklist-del';
        editBtn.innerHTML = '<i class="ri-edit-line"></i>';
        editBtn.title = '编辑';
        editBtn.onclick = function() { startEditRating(textSpan, item, items); };
        row.appendChild(editBtn);

        var delBtn = document.createElement('button');
        delBtn.className = 'checklist-del';
        delBtn.innerHTML = '<i class="ri-delete-bin-line"></i>';
        delBtn.title = '删除';
        delBtn.onclick = function() {
            UI.confirm('删除', '确定删除「' + item.name + '」？所有房源的该项评分都会同步删除。', function() {
                var next = items.filter(function(i) { return i.id !== item.id; });
                DB.setSetting('defaultRatings', next).then(function() {
                    pruneHouseRatingKeys([item.id]);
                    renderRatingTemplate(next);
                    refreshHouseDetailSections();
                });
            });
        };
        row.appendChild(delBtn);

        return row;
    }

    function bindRatingTemplate() {
        var toolbar = document.getElementById('default-ratings-toolbar');
        var container = document.getElementById('default-ratings');
        if (toolbar && container) {
            var allCb = toolbar.querySelector('.checklist-all-cb');
            var delBtn = toolbar.querySelector('.checklist-batch-del');
            var copyBtn = toolbar.querySelector('.checklist-copy-all');
            if (copyBtn) {
                copyBtn.onclick = function() {
                    copyItemsText(getItemTexts(container), copyBtn);
                };
            }
            allCb.onchange = function() {
                var cbs = container.querySelectorAll('.checklist-item-cb');
                for (var i = 0; i < cbs.length; i++) cbs[i].checked = allCb.checked;
                updateChecklistToolbar(container);
            };
            delBtn.onclick = function() {
                var cbs = container.querySelectorAll('.checklist-item-cb');
                var ids = [];
                for (var i = 0; i < cbs.length; i++) {
                    if (cbs[i].checked) ids.push(cbs[i].closest('.checklist-item').dataset.id);
                }
                if (ids.length === 0) return;
                UI.confirm('删除', '确定删除选中的 ' + ids.length + ' 项？所有房源的对应评分都会同步删除。', function() {
                    DB.getSetting('defaultRatings').then(function(items) {
                        items = (items || []).filter(function(it) { return ids.indexOf(it.id) === -1; });
                        pruneHouseRatingKeys(ids);
                        DB.setSetting('defaultRatings', items);
                        renderRatingTemplate(items);
                        refreshHouseDetailSections();
                    });
                });
            };
        }

        var pasteInput = document.getElementById('input-paste-rating');
        var pasteBtn = document.getElementById('btn-rating-paste');
        if (pasteInput && pasteBtn) {
            pasteBtn.onclick = function() {
                var text = pasteInput.value;
                if (!text.trim()) { UI.toast('请先粘贴内容', 'error'); return; }
                var lines = text.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(function(l) { return l; });
                if (lines.length === 0) { UI.toast('请先粘贴内容', 'error'); return; }
                DB.getSetting('defaultRatings').then(function(items) {
                    items = items || [];
                    lines.forEach(function(t) {
                        items.push({ id: UI.genId('r_'), name: t, value: 0 });
                    });
                    DB.setSetting('defaultRatings', items);
                    pasteInput.value = '';
                    renderRatingTemplate(items);
                    refreshHouseDetailSections();
                    UI.toast('已添加 ' + lines.length + ' 项', 'success');
                });
            };
        }

        var addInput = document.getElementById('input-rating-add');
        var addBtn = document.getElementById('btn-rating-item-add');
        if (addInput && addBtn) {
            addBtn.onclick = function() {
                var text = addInput.value.trim();
                if (!text) return;
                DB.getSetting('defaultRatings').then(function(items) {
                    items = items || [];
                    items.push({ id: UI.genId('r_'), name: text, value: 0 });
                    DB.setSetting('defaultRatings', items);
                    addInput.value = '';
                    renderRatingTemplate(items);
                    refreshHouseDetailSections();
                });
            };
            addInput.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') addBtn.click();
            });
        }
    }

    function createChecklistRow(item, isTemplate, house, conf) {
        conf = conf || CHECKLIST_CONF.basic;
        var renderer = getChecklistRenderer(conf.settingKey);
        var row = document.createElement('div');
        row.className = 'checklist-item';
        row.dataset.id = item.id;

        if (isTemplate) {
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.className = 'checklist-item-cb';
            cb.onchange = function() { updateChecklistToolbar(row.parentNode); };
            row.appendChild(cb);
        }

        var textSpan = document.createElement('span');
        textSpan.className = 'checklist-item-text';
        textSpan.textContent = item.text;
        if (item.state === 'done') textSpan.classList.add('done');
        else if (item.state === 'fail') textSpan.classList.add('failed');
        if (isTemplate) {
            textSpan.ondblclick = function() { startEditText(textSpan, item, conf); };
        }
        row.appendChild(textSpan);

        if (!isTemplate) {
            var btns = document.createElement('div');
            btns.className = 'checklist-btns';

            var checkBtn = document.createElement('button');
            checkBtn.className = 'check-state-btn' + (item.state === 'done' ? ' check' : '');
            checkBtn.innerHTML = item.state === 'done'
                ? '<span class="state-dot"><i class="ri-check-line"></i></span>'
                : '<span class="state-dot state-dot--empty"></span>';
            checkBtn.title = '通过';
            checkBtn.onclick = function() { setChecklistState(house, item.id, 'done', conf); };

            var failBtn = document.createElement('button');
            failBtn.className = 'check-state-btn' + (item.state === 'fail' ? ' fail' : '');
            failBtn.innerHTML = item.state === 'fail'
                ? '<span class="state-dot"><i class="ri-close-line"></i></span>'
                : '<span class="state-dot state-dot--empty"></span>';
            failBtn.title = '不通过';
            failBtn.onclick = function() { setChecklistState(house, item.id, 'fail', conf); };

            btns.appendChild(checkBtn);
            btns.appendChild(failBtn);
            row.appendChild(btns);
        }

        if (isTemplate) {
            var editBtn = document.createElement('button');
            editBtn.className = 'checklist-del';
            editBtn.innerHTML = '<i class="ri-edit-line"></i>';
            editBtn.title = '编辑';
            editBtn.onclick = function() { startEditText(textSpan, item, conf); };
            row.appendChild(editBtn);

            var delBtn = document.createElement('button');
            delBtn.className = 'checklist-del';
            delBtn.innerHTML = '<i class="ri-delete-bin-line"></i>';
            delBtn.title = '删除';
            delBtn.onclick = function() {
                UI.confirm('删除', '确定删除「' + item.text + '」？所有房源的该项都会同步删除。', function() {
                    DB.getSetting(conf.settingKey).then(function(items) {
                        items = (items || []).filter(function(i) { return i.id !== item.id; });
                        DB.setSetting(conf.settingKey, items);
                        renderer(items);
                        refreshHouseDetailSections();
                    });
                });
            };
            row.appendChild(delBtn);
        }

        return row;
    }

    function setChecklistState(house, itemId, state, conf) {
        if (!house) return;
        house.checklistStates = house.checklistStates || {};
        var next = house.checklistStates[itemId] === state ? null : state;
        house.checklistStates[itemId] = next;
        DB.putHouse(house).then(function() {
            var rows = document.querySelectorAll('.checklist-item[data-id="' + itemId + '"]');
            for (var i = 0; i < rows.length; i++) applyChecklistRowState(rows[i], next);
            refreshChecklistStats(conf, house);
        });
    }

    function refreshChecklistStats(conf, house) {
        if (!conf || !conf.houseListId) return;
        DB.getSetting(conf.settingKey).then(function(defaults) {
            defaults = defaults || [];
            var states = (house && house.checklistStates) || {};
            var items = defaults.map(function(d) {
                return { id: d.id, text: d.text, state: states[d.id] || null };
            });
            updateChecklistStats(conf, items);
        });
    }

    function applyChecklistRowState(row, state) {
        var textSpan = row.querySelector('.checklist-item-text');
        var btns = row.querySelectorAll('.check-state-btn');
        if (!textSpan || btns.length < 2) return;
        var checkBtn = btns[0];
        var failBtn = btns[1];
        textSpan.classList.toggle('done', state === 'done');
        textSpan.classList.toggle('failed', state === 'fail');
        checkBtn.classList.toggle('check', state === 'done');
        failBtn.classList.toggle('fail', state === 'fail');
        checkBtn.innerHTML = state === 'done'
            ? '<span class="state-dot"><i class="ri-check-line"></i></span>'
            : '<span class="state-dot state-dot--empty"></span>';
        failBtn.innerHTML = state === 'fail'
            ? '<span class="state-dot"><i class="ri-close-line"></i></span>'
            : '<span class="state-dot state-dot--empty"></span>';
    }

    function isHouseDetailOpen() {
        var el = document.getElementById('page-house-detail');
        return !!currentHouseId && !!el && el.classList.contains('active');
    }

    function refreshHouseDetailSections() {
        if (!isHouseDetailOpen()) return;
        renderHouseRatings();
        renderHouseChecklist();
    }

    function pruneHouseRatingKeys(removedIds) {
        if (!removedIds || removedIds.length === 0) return Promise.resolve();
        return DB.getAllHouses().then(function(houses) {
            var jobs = [];
            (houses || []).forEach(function(h) {
                var values = h.ratingValues || {};
                var changed = false;
                removedIds.forEach(function(id) {
                    if (Object.prototype.hasOwnProperty.call(values, id)) {
                        delete values[id];
                        changed = true;
                    }
                });
                if (changed) jobs.push(DB.putHouse(h));
            });
            return Promise.all(jobs);
        });
    }

    function pruneHouseChecklistKeys(removedIds) {
        if (!removedIds || removedIds.length === 0) return Promise.resolve();
        return DB.getAllHouses().then(function(houses) {
            var jobs = [];
            (houses || []).forEach(function(h) {
                var states = h.checklistStates || {};
                var changed = false;
                removedIds.forEach(function(id) {
                    if (Object.prototype.hasOwnProperty.call(states, id)) {
                        delete states[id];
                        changed = true;
                    }
                });
                if (changed) jobs.push(DB.putHouse(h));
            });
            return Promise.all(jobs);
        });
    }

    function startEditText(span, item, conf) {
        conf = conf || CHECKLIST_CONF.basic;
        var parent = span.parentNode;
        if (!parent || parent.querySelector('.checklist-edit-input')) return;
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'checklist-edit-input';
        input.value = item.text;
        parent.insertBefore(input, span);
        span.style.display = 'none';
        input.focus();
        input.select();
        var finished = false;
        function finish(save) {
            if (finished) return;
            finished = true;
            var next = input.value.trim();
            span.textContent = item.text;
            span.style.display = '';
            input.remove();
            if (!save || !next || next === item.text) return;
            item.text = next;
            span.textContent = next;
            var updated = null;
            DB.getSetting(conf.settingKey).then(function(items) {
                items = items || [];
                items.forEach(function(it) { if (it.id === item.id) it.text = next; });
                updated = items;
                return DB.setSetting(conf.settingKey, items);
            }).then(function() {
                var renderer = getChecklistRenderer(conf.settingKey);
                renderer(updated || []);
                refreshHouseDetailSections();
                UI.toast('已保存', 'success');
            }).catch(function() {
                UI.toast('保存失败', 'error');
            });
        }
        input.onblur = function() { finish(true); };
        input.onkeydown = function(e) {
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        };
    }

    function startEditRating(span, item, items) {
        var parent = span.parentNode;
        if (!parent || parent.querySelector('.checklist-edit-input')) return;
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'checklist-edit-input';
        input.value = item.name;
        parent.insertBefore(input, span);
        span.style.display = 'none';
        input.focus();
        input.select();
        var finished = false;
        function finish(save) {
            if (finished) return;
            finished = true;
            var next = input.value.trim();
            span.textContent = item.name;
            span.style.display = '';
            input.remove();
            if (!save || !next || next === item.name) return;
            item.name = next;
            span.textContent = next;
            DB.setSetting('defaultRatings', items).then(function() {
                refreshHouseDetailSections();
                UI.toast('已保存', 'success');
            }).catch(function() {
                UI.toast('保存失败', 'error');
            });
        }
        input.onblur = function() { finish(true); };
        input.onkeydown = function(e) {
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        };
    }

    var NAV = null;
    function hideNav() { if (NAV) NAV.classList.add('hidden'); }
    function showNav() { if (NAV) NAV.classList.remove('hidden'); }

    var savedListScrollTop = 0;

    function openHouseDetail(id) {
        var listEl = document.getElementById('house-list');
        if (listEl) savedListScrollTop = listEl.scrollTop;
        closeVideoViewer();
        currentHouseId = id;
        isBasicEditing = false;
        hideNav();
        document.getElementById('btn-house-edit').classList.remove('hidden');
        document.getElementById('btn-house-delete').classList.remove('hidden');
        document.getElementById('page-house-edit').classList.remove('active');
        UI.showPage('page-house-detail');
        renderHouseDetail();
    }

    function renderHouseDetail() {
        DB.getHouse(currentHouseId).then(function(h) {
            if (!h) {
                UI.toast('房源数据不存在', 'error');
                showNav();
                UI.showPage('page-home');
                renderHouseList();
                return;
            }
            var titleEl = document.getElementById('house-detail-title');
            titleEl.textContent = h.name || '房源详情';

            var basic = document.getElementById('house-basic-info');
            basic.innerHTML = '';
            if (isBasicEditing) {
                BASIC_FIELDS.forEach(function(f) {
                    var row = document.createElement('div');
                    row.className = 'house-info-edit';
                    var input = document.createElement('input');
                    input.type = f.inputType || 'text';
                    input.className = 'form-input';
                    input.id = 'basic-edit-' + f.key;
                    input.placeholder = f.placeholder || '';
                    input.value = h[f.key] == null ? '' : String(h[f.key]);
                    row.innerHTML = '<label>' + f.label + '</label>';
                    row.appendChild(input);
                    basic.appendChild(row);
                });
                document.getElementById('btn-basic-edit').innerHTML = '<i class="ri-check-line"></i> 完成';
            } else {
                BASIC_FIELDS.forEach(function(f) {
                    var raw = h[f.key];
                    var text = (raw == null || String(raw).trim() === '') ? '--' : String(raw).trim() + (f.unit || '');
                    var row = document.createElement('div');
                    row.className = 'house-info-row';
                    row.innerHTML = '<span class="house-info-label">' + f.label + '</span><span class="house-info-value">' + text + '</span>';
                    basic.appendChild(row);
                });
                document.getElementById('btn-basic-edit').innerHTML = '<i class="ri-edit-line"></i> 编辑';
            }

            var statusEl = document.getElementById('input-house-status');
            if (statusEl) statusEl.value = h.status || '';

            renderHouseVideos();
            renderHousePhotos();
            renderHouseRatings();
            renderHouseChecklist();

            document.getElementById('house-notes').value = h.notes || '';
        }).catch(function(err) {
            UI.toast('详情加载失败: ' + ((err && err.message) || '未知错误'), 'error');
        });
    }

    function openPhotoViewer(src) {
        var viewer = document.getElementById('photo-viewer');
        var img = document.getElementById('photo-viewer-img');
        var closeBtn = document.getElementById('photo-viewer-close');
        if (!viewer || !img) return;
        img.src = src;
        viewer.classList.remove('hidden');
        closeBtn.onclick = function(e) {
            e.stopPropagation();
            closePhotoViewer();
        };
        viewer.onclick = function(e) {
            if (e.target === viewer) closePhotoViewer();
        };
        document.addEventListener('keydown', handlePhotoViewerKey);
    }

    function handlePhotoViewerKey(e) {
        if (e.key === 'Escape') {
            document.removeEventListener('keydown', handlePhotoViewerKey);
            closePhotoViewer();
        }
    }

    function closePhotoViewer() {
        var viewer = document.getElementById('photo-viewer');
        var img = document.getElementById('photo-viewer-img');
        if (!viewer) return;
        viewer.classList.add('hidden');
        if (img) img.src = '';
        document.removeEventListener('keydown', handlePhotoViewerKey);
    }

    function renderHousePhotos() {
        DB.getPhotosByHouse(currentHouseId).then(function(photos) {
            var container = document.getElementById('house-photos');
            container.innerHTML = '';
            if (photos.length === 0) {
                container.innerHTML = '<div class="house-photo-empty">还没有照片</div>';
                return;
            }
            photos.forEach(function(p) {
                var item = document.createElement('div');
                item.className = 'house-photo-item';
                var inner = p.data
                    ? '<img src="' + p.data + '" alt="">'
                    : '<div class="house-photo-empty">照片数据丢失</div>';
                item.innerHTML = inner + '<button class="house-photo-del"><i class="ri-close-line"></i></button>';
                item.onclick = function() { if (p.data) openPhotoViewer(p.data); };
                item.querySelector('.house-photo-del').onclick = function(e) {
                    e.stopPropagation();
                    UI.confirm('删除照片', '确定删除这张照片？', function() {
                        DB.deletePhoto(p.id).then(function() {
                            renderHousePhotos();
                            UI.toast('已删除', 'success');
                        });
                    });
                };
                container.appendChild(item);
            });
        });
    }

    var currentVideoUrl = null;

    function releaseVideoUrl() {
        if (!currentVideoUrl) return;
        try { URL.revokeObjectURL(currentVideoUrl); } catch(e) {}
        currentVideoUrl = null;
    }

    function formatDuration(sec) {
        sec = Math.round(sec || 0);
        var m = Math.floor(sec / 60);
        var s = sec % 60;
        return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    }

    function openVideoViewer(v) {
        var viewer = document.getElementById('video-viewer');
        var el = document.getElementById('video-viewer-el');
        var closeBtn = document.getElementById('video-viewer-close');
        if (!viewer || !el) return;
        if (!v) { UI.toast('视频数据丢失', 'error'); return; }
        var loadBlob;
        if (v.blob) {
            loadBlob = Promise.resolve(v.blob);
        } else {
            loadBlob = DB.getVideoBlob(v.id);
        }
        loadBlob.then(function(blob) {
            if (!blob) { UI.toast('视频数据丢失', 'error'); return; }
            releaseVideoUrl();
            currentVideoUrl = URL.createObjectURL(blob);
            el.src = currentVideoUrl;
            viewer.classList.remove('hidden');
            el.play().catch(function() {});
        }).catch(function() {
            UI.toast('视频读取失败', 'error');
        });
        closeBtn.onclick = function(e) {
            e.stopPropagation();
            closeVideoViewer();
        };
        viewer.onclick = function(e) {
            if (e.target === viewer) closeVideoViewer();
        };
        document.removeEventListener('keydown', handleVideoViewerKey);
        document.addEventListener('keydown', handleVideoViewerKey);
    }

    function handleVideoViewerKey(e) {
        if (e.key === 'Escape') closeVideoViewer();
    }

    function closeVideoViewer() {
        var viewer = document.getElementById('video-viewer');
        var el = document.getElementById('video-viewer-el');
        if (!viewer) return;
        viewer.classList.add('hidden');
        if (el) {
            try { el.pause(); } catch(e) {}
            el.removeAttribute('src');
            el.load();
        }
        releaseVideoUrl();
        document.removeEventListener('keydown', handleVideoViewerKey);
    }

    function renderHouseVideos() {
        if (!currentHouseId) return;
        var container = document.getElementById('house-videos');
        DB.getVideosByHouse(currentHouseId).then(function(videos) {
            if (!container) return;
            container.innerHTML = '';
            if (videos.length === 0) {
                container.innerHTML = '<div class="house-photo-empty">还没有视频</div>';
                return;
            }
            videos.forEach(function(v) {
                var item = document.createElement('div');
                item.className = 'house-video-item';
                var thumbSrc = v.thumb || '';
                var inner = thumbSrc
                    ? '<img src="' + thumbSrc + '" alt="">'
                    : '<div class="house-video-fallback"><i class="ri-vidicon-line"></i></div>';
                item.innerHTML = inner +
                    '<span class="house-video-duration">' + formatDuration(v.duration) + '</span>' +
                    '<span class="house-video-play"><i class="ri-play-fill"></i></span>' +
                    '<button class="house-photo-del"><i class="ri-close-line"></i></button>';
                item.onclick = function() { openVideoViewer(v); };
                item.querySelector('.house-photo-del').onclick = function(e) {
                    e.stopPropagation();
                    UI.confirm('删除视频', '确定删除这段视频？', function() {
                        DB.deleteVideo(v.id).then(function() {
                            renderHouseVideos();
                            UI.toast('已删除', 'success');
                        });
                    });
                };
                container.appendChild(item);
            });
        }).catch(function() {
            if (container) {
                container.innerHTML = '<div class="house-photo-empty">视频加载失败</div>';
            }
        });
    }

    function extractVideoThumb(file) {
        return new Promise(function(resolve) {
            var url = URL.createObjectURL(file);
            var video = document.createElement('video');
            var done = false;
            function finish(result) {
                if (done) return;
                done = true;
                try { URL.revokeObjectURL(url); } catch(e) {}
                resolve(result);
            }
            var timer = setTimeout(function() { finish({ thumb: '', duration: video.duration || 0 }); }, 3000);
            video.preload = 'metadata';
            video.muted = true;
            video.playsInline = true;
            video.onloadedmetadata = function() {
                var duration = video.duration || 0;
                var seekTo = Math.min(0.2, duration > 0 ? duration / 2 : 0);
                if (!seekTo) {
                    clearTimeout(timer);
                    finish({ thumb: '', duration: duration });
                    return;
                }
                try {
                    video.currentTime = seekTo;
                } catch(e) {
                    clearTimeout(timer);
                    finish({ thumb: '', duration: duration });
                }
            };
            video.onseeked = function() {
                var w = video.videoWidth || 0;
                var h = video.videoHeight || 0;
                var thumb = '';
                if (w && h) {
                    var ratio = Math.min(320 / w, 320 / h, 1);
                    var canvas = document.createElement('canvas');
                    canvas.width = Math.round(w * ratio);
                    canvas.height = Math.round(h * ratio);
                    var ctx = canvas.getContext('2d');
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    try {
                        thumb = canvas.toDataURL('image/jpeg', 0.7);
                    } catch(e) { thumb = ''; }
                }
                clearTimeout(timer);
                finish({ thumb: thumb, duration: video.duration || 0 });
            };
            video.onerror = function() {
                clearTimeout(timer);
                finish({ thumb: '', duration: 0 });
            };
            video.src = url;
        });
    }

    function handleVideoFiles(files) {
        if (!currentHouseId) {
            UI.toast('请先打开房源', 'error');
            return;
        }
        var jobs = [];
        for (var i = 0; i < files.length; i++) {
            (function(file) {
                if (file.size > MAX_VIDEO_BYTES) {
                    UI.toast('「' + file.name + '」超过 ' + MAX_VIDEO_MB + ' MB，已跳过', 'error');
                    return;
                }
                jobs.push(extractVideoThumb(file).then(function(meta) {
                    return DB.addVideo({
                        id: UI.genId('v_'),
                        houseId: currentHouseId,
                        name: file.name || '视频',
                        size: file.size,
                        duration: meta.duration,
                        type: file.type || 'video/mp4',
                        thumb: meta.thumb,
                        blob: file,
                        createdAt: Date.now()
                    });
                }));
            })(files[i]);
        }
        if (jobs.length === 0) return;
        UI.toast('正在保存视频…', 'info');
        Promise.all(jobs).then(function() {
            UI.toast('视频已添加', 'success');
            renderHouseVideos();
        }).catch(function(err) {
            UI.toast(err.message || '视频保存失败', 'error');
        });
    }

    function migrateRatings(h, defaults) {
        var values = {};
        if (h.ratingValues) {
            for (var k in h.ratingValues) values[k] = h.ratingValues[k];
        }
        if (h.ratings && h.ratings.length) {
            h.ratings.forEach(function(old) {
                if (!old.value) return;
                defaults.forEach(function(d) {
                    if (d.name === old.name && !values[d.id]) values[d.id] = old.value;
                });
            });
            h.ratingValues = values;
            delete h.ratings;
            DB.putHouse(h);
            return values;
        }
        h.ratingValues = values;
        return values;
    }

    function getRatingTotal(h) {
        if (!h) return 0;
        var total = 0;
        var values = h.ratingValues || {};
        var hasValues = false;
        for (var k in values) {
            hasValues = true;
            total += values[k] || 0;
        }
        if (!hasValues && h.ratings && h.ratings.length) {
            h.ratings.forEach(function(r) {
                total += r.value || 0;
            });
        }
        return total;
    }

    function updateRatingTotal(h, defaults) {
        var el = document.getElementById('house-rating-total');
        if (!el) return;
        var values = (h && h.ratingValues) || {};
        var total = 0;
        var max = 0;
        defaults.forEach(function(d) {
            total += values[d.id] || 0;
            max += 5;
        });
        el.textContent = '总评分 ' + total + (max ? ' / ' + max : '');
    }

    function renderHouseRatings() {
        if (!currentHouseId) return;
        DB.getHouse(currentHouseId).then(function(h) {
            if (!h) return;
            DB.getSetting('defaultRatings').then(function(defaults) {
                defaults = defaults || [];
                var values = migrateRatings(h, defaults);
                var container = document.getElementById('house-ratings');
                if (!container) return;
                container.innerHTML = '';
                if (defaults.length === 0) {
                    container.innerHTML = '<div class="checklist-empty">暂无评分项，请到「评分」页面添加</div>';
                    updateRatingTotal(h, defaults);
                    return;
                }
                defaults.forEach(function(d) {
                    var item = document.createElement('div');
                    item.className = 'rating-item';
                    item.innerHTML =
                        '<span class="rating-item-name"></span>' +
                        '<div class="rating-item-stars"></div>';
                    item.querySelector('.rating-item-name').textContent = d.name;
                    var stars = item.querySelector('.rating-item-stars');
                    var cur = values[d.id] || 0;
                    for (var i = 1; i <= 5; i++) {
                        var star = document.createElement('span');
                        star.className = 'rating-star' + (i <= cur ? ' active' : '');
                        star.innerHTML = '<i class="ri-star-fill"></i>';
                        star.onclick = (function(val) {
                            return function() {
                                DB.getHouse(currentHouseId).then(function(hh) {
                                    hh.ratingValues = hh.ratingValues || {};
                                    hh.ratingValues[d.id] = hh.ratingValues[d.id] === val ? 0 : val;
                                    hh.updatedAt = Date.now();
                                    DB.putHouse(hh).then(function() {
                                        renderHouseRatings();
                                        renderHouseList();
                                    });
                                });
                            };
                        })(i);
                        stars.appendChild(star);
                    }
                    container.appendChild(item);
                });
                updateRatingTotal(h, defaults);
            });
        });
    }

    function renderHouseChecklist() {
        DB.getHouse(currentHouseId).then(function(h) {
            if (!h) return;
            ['basic', 'detail', 'backup1', 'backup2'].forEach(function(key) {
                var conf = CHECKLIST_CONF[key];
                renderHouseChecklistByConf(h, conf, conf.houseListId);
            });
        });
    }

    function updateChecklistStats(conf, items) {
        if (!conf.statsId) return;
        var el = document.getElementById(conf.statsId);
        if (!el) return;
        var total = items.length;
        var done = 0;
        var fail = 0;
        items.forEach(function(it) {
            if (it.state === 'done') done++;
            else if (it.state === 'fail') fail++;
        });
        el.innerHTML =
            '<span class="checklist-stat">共 <b>' + total + '</b> 项</span>' +
            '<span class="checklist-stat checklist-stat--done">通过 <b>' + done + '</b></span>' +
            '<span class="checklist-stat checklist-stat--fail">不通过 <b>' + fail + '</b></span>';
    }

    function renderHouseChecklistByConf(h, conf, containerId) {
        DB.getSetting(conf.settingKey).then(function(defaults) {
            defaults = defaults || [];
            if (conf === CHECKLIST_CONF.basic && h.checklist && h.checklist.length) {
                var migrated = h.checklistStates || {};
                h.checklist.forEach(function(old) {
                    if (!old.state) return;
                    defaults.forEach(function(d) {
                        if (d.text === old.text) migrated[d.id] = old.state;
                    });
                });
                h.checklistStates = migrated;
                delete h.checklist;
                DB.putHouse(h);
            }
            var states = h.checklistStates || {};
            var items = defaults.map(function(d) {
                return { id: d.id, text: d.text, state: states[d.id] || null };
            });
            var container = document.getElementById(containerId);
            if (!container) return;
            container.innerHTML = '';
            updateChecklistStats(conf, items);
            if (items.length === 0) {
                container.innerHTML = '<div class="checklist-empty">清单为空，请到「清单模板」页面添加</div>';
                return;
            }
            items.forEach(function(item) {
                container.appendChild(createChecklistRow(item, false, h, conf));
            });
        });
    }



    function openNewHouse() {
        currentHouseId = null;
        hideNav();
        document.getElementById('house-edit-title').textContent = '新建房源';
        ['input-house-name', 'input-house-address', 'input-house-type', 'input-house-area', 'input-house-price', 'input-house-floor', 'input-house-decoration'].forEach(function(id) {
            document.getElementById(id).value = '';
        });
        document.getElementById('page-house-detail').classList.remove('active');
        UI.showPage('page-house-edit');
    }

    function openEditHouse() {
        flushHouseDetailNotes();
        hideNav();
        DB.getHouse(currentHouseId).then(function(h) {
            document.getElementById('house-edit-title').textContent = '编辑房源';
            document.getElementById('input-house-name').value = h.name || '';
            document.getElementById('input-house-address').value = h.address || '';
            document.getElementById('input-house-type').value = h.type || '';
            document.getElementById('input-house-area').value = h.area || '';
            document.getElementById('input-house-price').value = h.price || '';
            document.getElementById('input-house-floor').value = h.floor || '';
            document.getElementById('input-house-decoration').value = h.decoration || '';
            UI.showPage('page-house-edit');
        });
    }

    function saveHouse() {
        var name = document.getElementById('input-house-name').value.trim();
        if (!name) { UI.toast('请输入房源名称', 'error'); return; }
        var data = {
            name: name,
            address: document.getElementById('input-house-address').value.trim(),
            type: document.getElementById('input-house-type').value.trim(),
            area: document.getElementById('input-house-area').value.trim(),
            price: document.getElementById('input-house-price').value.trim(),
            floor: document.getElementById('input-house-floor').value.trim(),
            decoration: document.getElementById('input-house-decoration').value.trim()
        };
        if (currentHouseId) {
            DB.getHouse(currentHouseId).then(function(h) {
                Object.assign(h, data);
                h.updatedAt = Date.now();
                DB.putHouse(h).then(function() {
                    UI.toast('已保存', 'success');
                    openHouseDetail(currentHouseId);
                    renderHouseList();
                });
            });
        } else {
            var newHouse = Object.assign({
                id: UI.genId('h_'),
                createdAt: Date.now(),
                updatedAt: Date.now(),
                checklistStates: {},
                ratingValues: {},
                geo: null, checkin: null, status: '', notes: ''
            }, data);
            DB.addHouse(newHouse).then(function() {
                UI.toast('已创建', 'success');
                currentHouseId = newHouse.id;
                openHouseDetail(newHouse.id);
                renderHouseList();
            });
        }
    }

    function deleteCurrentHouse() {
        UI.confirm('删除房源', '确定删除此房源？所有照片和清单都会删除，无法恢复。', function() {
            DB.deleteHouse(currentHouseId).then(function() {
                UI.toast('已删除', 'success');
                currentHouseId = null;
                showNav();
                UI.showPage('page-home');
                renderHouseList();
            });
        });
    }

    function renderNoteList() {
        DB.getAllNotes().then(function(notes) {
            notes.sort(function(a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
            var listEl = document.getElementById('note-list');
            var searchEl = document.getElementById('input-note-search');
            var keyword = searchEl ? searchEl.value.trim().toLowerCase() : '';
            listEl.innerHTML = '';
            if (keyword) {
                notes = notes.filter(function(n) {
                    return (n.title || '').toLowerCase().indexOf(keyword) !== -1;
                });
            }
            if (notes.length === 0) {
                listEl.appendChild(UI.empty(keyword ? '没有匹配的记事' : '还没有记事，点击右上角添加'));
                updateNoteListFade();
                return;
            }
            notes.forEach(function(n) {
                var card = document.createElement('div');
                card.className = 'note-card';
                card.innerHTML =
                    '<div class="note-card-info">' +
                        '<div class="note-card-name">' + (n.title || '无标题') + '</div>' +
                        '<div class="note-card-time">创建 ' + UI.formatDateTime(n.createdAt) + '</div>' +
                        '<div class="note-card-time">修改 ' + UI.formatDateTime(n.updatedAt) + '</div>' +
                    '</div>' +
                    '<button class="note-card-edit" title="编辑"><i class="ri-edit-line"></i></button>' +
                    '<button class="note-card-delete" title="删除"><i class="ri-delete-bin-line"></i></button>' +
                    '<i class="ri-arrow-right-s-line note-card-arrow"></i>';
                card.onclick = function() { openNoteDetail(n.id); };
                card.querySelector('.note-card-edit').onclick = function(e) {
                    e.stopPropagation();
                    openNoteEdit(n.id);
                };
                card.querySelector('.note-card-delete').onclick = function(e) {
                    e.stopPropagation();
                    deleteNote(n);
                };
                listEl.appendChild(card);
            });
            updateNoteListFade();
        });
    }

    function deleteNote(n) {
        UI.confirm('删除记事', '确定删除「' + (n.title || '无标题') + '」？删除后无法恢复。', function() {
            DB.deleteNote(n.id).then(function() {
                UI.toast('已删除', 'success');
                renderNoteList();
            });
        });
    }

    function openNoteDetail(id) {
        currentNoteId = id;
        currentNoteContent = '';
        DB.getNote(id).then(function(n) {
            if (!n) return;
            currentNoteContent = n.content || '';
            document.getElementById('note-detail-title').textContent = n.title || '无标题';
            document.getElementById('note-detail-heading').textContent = n.title || '无标题';
            document.getElementById('note-detail-time').textContent =
                '创建 ' + UI.formatDateTime(n.createdAt) + ' · 修改 ' + UI.formatDateTime(n.updatedAt);
            var bodyEl = document.getElementById('note-detail-body');
            bodyEl.textContent = n.content || '';
            bodyEl.classList.toggle('note-detail-body--empty', !(n.content || '').trim());
            if (!(n.content || '').trim()) bodyEl.textContent = '暂无内容';
            hideNav();
            UI.showPage('page-note-detail');
        });
    }

    function openNoteEdit(id, fromDetail) {
        currentNoteId = id || null;
        noteEditFromDetail = !!fromDetail;
        hideNav();
        if (!id) {
            document.getElementById('note-edit-title').textContent = '新建记事';
            document.getElementById('input-note-title').value = '';
            document.getElementById('input-note-content').value = '';
            UI.showPage('page-note-edit');
            return;
        }
        DB.getNote(id).then(function(n) {
            if (!n) return;
            document.getElementById('note-edit-title').textContent = n.title || '无标题';
            document.getElementById('input-note-title').value = n.title || '';
            document.getElementById('input-note-content').value = n.content || '';
            UI.showPage('page-note-edit');
        });
    }

    function openNewNote() {
        openNoteEdit(null);
    }

    function saveNote() {
        var title = document.getElementById('input-note-title').value.trim();
        var content = document.getElementById('input-note-content').value;
        if (!title && !content.trim()) { UI.toast('请输入标题或内容', 'error'); return; }
        var now = Date.now();
        if (currentNoteId) {
            DB.getNote(currentNoteId).then(function(n) {
                n.title = title || '无标题';
                n.content = content;
                n.updatedAt = now;
                DB.putNote(n).then(function() {
                    UI.toast('已保存', 'success');
                    renderNoteList();
                    openNoteDetail(n.id);
                });
            });
        } else {
            var newNote = {
                id: UI.genId('n_'),
                title: title || '无标题',
                content: content,
                createdAt: now,
                updatedAt: now
            };
            DB.putNote(newNote).then(function() {
                UI.toast('已创建', 'success');
                renderNoteList();
                openNoteDetail(newNote.id);
            });
        }
    }

    function initNav() {
        document.querySelectorAll('.nav-item').forEach(function(btn) {
            btn.onclick = function() {
                showNav();
                flushHouseDetailNotes();
                if (btn.dataset.page !== 'home' && houseBatchMode) {
                    houseBatchMode = false;
                    selectedHouseIds = [];
                    updateHouseBatchBar();
                }
                UI.switchTab(btn.dataset.page);
                if (btn.dataset.page === 'home') renderHouseList();
                if (btn.dataset.page === 'ratings') {
                    DB.getSetting('defaultRatings').then(function(items) {
                        renderRatingTemplate(items);
                    });
                }
                if (btn.dataset.page === 'checklist') {
                    ['basic', 'detail', 'backup1', 'backup2'].forEach(function(key) {
                        var conf = CHECKLIST_CONF[key];
                        DB.getSetting(conf.settingKey).then(function(items) {
                            renderChecklistTemplate(items, conf);
                        });
                    });
                }
                if (btn.dataset.page === 'notes') renderNoteList();
                if (btn.dataset.page === 'settings') updateStorageDesc();
            };
        });

        document.getElementById('btn-note-new').onclick = openNewNote;
        var noteSearchEl = document.getElementById('input-note-search');
        if (noteSearchEl) noteSearchEl.addEventListener('input', renderNoteList);
        document.getElementById('btn-page-refresh').onclick = function() {
            if (window.caches) {
                caches.keys().then(function(keys) {
                    return Promise.all(keys.map(function(k) { return caches.delete(k); }));
                }).catch(function() {}).then(function() { location.reload(); });
                return;
            }
            location.reload();
        };
        document.getElementById('btn-note-edit-back').onclick = function() {
            if (currentNoteId && noteEditFromDetail) { openNoteDetail(currentNoteId); return; }
            showNav();
            UI.showPage('page-notes');
            renderNoteList();
        };
        document.getElementById('btn-note-save').onclick = saveNote;
        document.getElementById('btn-note-copy').onclick = function() {
            var content = document.getElementById('input-note-content').value;
            copyNoteText(content, this);
        };
        document.getElementById('btn-note-detail-copy').onclick = function() {
            copyNoteText(currentNoteContent, this);
        };
        document.getElementById('btn-note-detail-back').onclick = function() {
            showNav();
            UI.showPage('page-notes');
            renderNoteList();
        };
        document.getElementById('btn-note-detail-edit').onclick = function() {
            openNoteEdit(currentNoteId, true);
        };

        document.getElementById('btn-house-new').onclick = openNewHouse;
        bindHouseSortMenu();
        document.getElementById('btn-house-batch').onclick = function() { setHouseBatchMode(!houseBatchMode); };
        document.getElementById('btn-house-batch-cancel').onclick = function() { setHouseBatchMode(false); };
        document.getElementById('btn-house-batch-del').onclick = deleteSelectedHouses;
        document.getElementById('house-batch-all').onchange = function(e) {
            var checked = e.target.checked;
            selectedHouseIds = [];
            document.querySelectorAll('.house-card-cb').forEach(function(cb) { cb.checked = checked; });
            document.querySelectorAll('.house-card').forEach(function(card) { card.classList.toggle('house-card--selected', checked); });
            if (checked) {
                document.querySelectorAll('.house-card-cb').forEach(function(cb) {
                    var id = cb.dataset.houseId;
                    if (id && selectedHouseIds.indexOf(id) === -1) selectedHouseIds.push(id);
                });
            }
            updateHouseBatchBar();
        };
        document.getElementById('btn-house-detail-back').onclick = function() {
            closeVideoViewer();
            closePhotoViewer();
            saveHouseDetailNotes();
            showNav();
            UI.showPage('page-home');
            pendingScrollTop = savedListScrollTop;
            renderHouseList();
        };
        document.getElementById('btn-house-edit').onclick = openEditHouse;
        document.getElementById('btn-house-delete').onclick = deleteCurrentHouse;
        document.getElementById('btn-house-edit-back').onclick = function() {
            if (currentHouseId) openHouseDetail(currentHouseId);
            else { showNav(); UI.showPage('page-home'); }
        };
        document.getElementById('btn-house-save').onclick = saveHouse;

        document.getElementById('input-home-search').addEventListener('input', renderHouseList);

        var notesEl = document.getElementById('house-notes');
        if (notesEl) {
            notesEl.addEventListener('input', function() {
                if (notesAutoSaveTimer) clearTimeout(notesAutoSaveTimer);
                notesAutoSaveTimer = setTimeout(function() {
                    notesAutoSaveTimer = null;
                    saveHouseDetailNotes();
                }, 800);
            });
            notesEl.addEventListener('blur', function() {
                if (notesAutoSaveTimer) { clearTimeout(notesAutoSaveTimer); notesAutoSaveTimer = null; }
                saveHouseDetailNotes();
            });
        }

        document.querySelectorAll('.theme-btn').forEach(function(btn) {
            btn.onclick = function() {
                var theme = btn.dataset.theme;
                UI.applyTheme(theme);
                DB.setSetting('theme', theme);
            };
        });

        document.getElementById('btn-basic-edit').onclick = function() {
            if (!isBasicEditing) {
                isBasicEditing = true;
                renderHouseDetail();
                return;
            }
            var nameEl = document.getElementById('basic-edit-name');
            var name = nameEl ? nameEl.value.trim() : '';
            if (!name) { UI.toast('请输入房源名称', 'error'); return; }
            DB.getHouse(currentHouseId).then(function(h) {
                BASIC_FIELDS.forEach(function(f) {
                    var el = document.getElementById('basic-edit-' + f.key);
                    if (el) h[f.key] = el.value.trim();
                });
                h.name = name;
                h.updatedAt = Date.now();
                DB.putHouse(h).then(function() {
                    isBasicEditing = false;
                    UI.toast('已保存', 'success');
                    renderHouseDetail();
                    renderHouseList();
                });
            });
        };

        var statusInput = document.getElementById('input-house-status');
        if (statusInput) {
            statusInput.onchange = function() {
                var value = statusInput.value.trim();
                DB.getHouse(currentHouseId).then(function(h) {
                    if ((h.status || '') === value) return;
                    h.status = value;
                    h.updatedAt = Date.now();
                    DB.putHouse(h).then(function() {
                        renderHouseList();
                    });
                });
            };
        }

        document.getElementById('btn-photo-camera').onclick = function() {
            document.getElementById('input-photo-camera').click();
        };
        document.getElementById('input-photo-camera').onchange = function(e) {
            if (e.target.files.length > 0) handlePhotoFiles(e.target.files);
            e.target.value = '';
        };
        document.getElementById('btn-photo-gallery').onclick = function() {
            document.getElementById('input-photo-gallery').click();
        };
        document.getElementById('input-photo-gallery').onchange = function(e) {
            if (e.target.files.length > 0) handlePhotoFiles(e.target.files);
            e.target.value = '';
        };

        var videoCaptureInput = document.getElementById('input-video-capture');
        var videoGalleryInput = document.getElementById('input-video-gallery');
        var btnVideoRecord = document.getElementById('btn-video-record');
        var btnVideoGallery = document.getElementById('btn-video-gallery');
        if (btnVideoRecord && videoCaptureInput) {
            btnVideoRecord.onclick = function() {
                videoCaptureInput.value = '';
                videoCaptureInput.click();
            };
            videoCaptureInput.onchange = function(e) {
                if (e.target.files.length > 0) handleVideoFiles(e.target.files);
                e.target.value = '';
            };
        }
        if (btnVideoGallery && videoGalleryInput) {
            btnVideoGallery.onclick = function() {
                videoGalleryInput.value = '';
                videoGalleryInput.click();
            };
            videoGalleryInput.onchange = function(e) {
                if (e.target.files.length > 0) handleVideoFiles(e.target.files);
                e.target.value = '';
            };
        }

        document.querySelectorAll('.sub-tab').forEach(function(btn) {
            btn.onclick = function() {
                var clTab = btn.dataset.clTab;
                if (clTab) {
                    document.querySelectorAll('[data-cl-tab]').forEach(function(b) {
                        b.classList.toggle('active', b === btn);
                    });
                    ['basic', 'detail', 'backup1', 'backup2'].forEach(function(key) {
                        document.getElementById(CHECKLIST_CONF[key].tabId).classList.toggle('hidden', clTab !== key);
                    });
                    return;
                }
                var hclTab = btn.dataset.hclTab;
                if (hclTab) {
                    document.querySelectorAll('[data-hcl-tab]').forEach(function(b) {
                        b.classList.toggle('active', b === btn);
                    });
                    ['basic', 'detail', 'backup1', 'backup2'].forEach(function(key) {
                        document.getElementById(CHECKLIST_CONF[key].houseTabId).classList.toggle('hidden', hclTab !== key);
                    });
                }
            };
        });

        bindChecklistPaste('input-paste-checklist', 'btn-checklist-paste', CHECKLIST_CONF.basic);
        bindChecklistPaste('input-paste-detail', 'btn-checklist-detail-paste', CHECKLIST_CONF.detail);
        bindChecklistPaste('input-paste-backup1', 'btn-checklist-backup1-paste', CHECKLIST_CONF.backup1);
        bindChecklistPaste('input-paste-backup2', 'btn-checklist-backup2-paste', CHECKLIST_CONF.backup2);

        bindChecklistAdd('input-checklist-add', 'btn-checklist-add', CHECKLIST_CONF.basic);
        bindChecklistAdd('input-detail-add', 'btn-checklist-detail-add', CHECKLIST_CONF.detail);
        bindChecklistAdd('input-backup1-add', 'btn-checklist-backup1-add', CHECKLIST_CONF.backup1);
        bindChecklistAdd('input-backup2-add', 'btn-checklist-backup2-add', CHECKLIST_CONF.backup2);

        bindChecklistToolbar(CHECKLIST_CONF.basic);
        bindChecklistToolbar(CHECKLIST_CONF.detail);
        bindChecklistToolbar(CHECKLIST_CONF.backup1);
        bindChecklistToolbar(CHECKLIST_CONF.backup2);

        bindRatingTemplate();

        document.getElementById('btn-data-export').onclick = function() {
            UI.confirm('导出数据', '将导出全部数据（房源、视频、照片、笔记、设置、评分项、清单模板），生成 JSON 备份文件。确定继续？', function() {
                UI.toast('正在整理数据…', 'info');
                DB.exportAll().then(function(data) {
                    var json = JSON.stringify(data);
                    var sizeMB = json.length / 1024 / 1024;
                    var blob = new Blob([json], { type: 'application/json' });
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    a.href = url;
                    a.download = 'seehouse-backup-' + UI.formatDateTime(Date.now()).replace(/[: ]/g, '-') + '.json';
                    a.click();
                    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
                    UI.toast('已导出（' + sizeMB.toFixed(1) + ' MB）', 'success');
                }).catch(function(err) {
                    UI.toast('导出失败: ' + err.message, 'error');
                });
            });
        };
        document.getElementById('btn-data-import').onclick = function() {
            document.getElementById('input-data-import').click();
        };
        document.getElementById('input-data-import').onchange = function(e) {
            var file = e.target.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function(ev) {
                var data;
                try {
                    data = JSON.parse(ev.target.result);
                } catch (err) {
                    UI.toast('文件格式错误，不是有效的JSON', 'error');
                    return;
                }
                if (!data || !data.houses) {
                    UI.toast('文件格式错误，缺少房源数据', 'error');
                    return;
                }
                var photoCount = (data.photos || []).length;
                var videoCount = (data.videos || []).length;
                var extra = videoCount ? '、' + videoCount + ' 段视频' : '';
                UI.confirm('导入数据', '将覆盖当前全部数据（房源、视频、照片、笔记、设置、评分项、清单模板），并导入 ' +
                    data.houses.length + ' 个房源、' + photoCount + ' 张照片' + extra + '。此操作不可撤销，确定继续？', function() {
                    UI.toast('正在导入…', 'info');
                    DB.importAll(data).then(function() {
                        UI.toast('导入成功', 'success');
                        DB.getSetting('theme').then(function(theme) {
                            UI.applyTheme(theme || 'light');
                        });
                        ['basic', 'detail', 'backup1', 'backup2'].forEach(function(key) {
                            var conf = CHECKLIST_CONF[key];
                            DB.getSetting(conf.settingKey).then(function(items) {
                                if (items) renderChecklistTemplate(items, conf);
                            });
                        });
                        renderHouseList();
                        updateStorageDesc();
                    }).catch(function(err) {
                        UI.toast('导入失败: ' + err.message, 'error');
                    });
                });
            };
            reader.readAsText(file);
            e.target.value = '';
        };
        document.getElementById('btn-data-clear').onclick = function() {
            UI.confirm('清除所有数据', '将永久删除全部房源、视频、照片、笔记、设置、评分项与清单模板，此操作不可恢复。建议先导出备份，确定继续？', function() {
                UI.confirm('再次确认', '数据删除后无法找回，确定要删除吗？', function() {
                    DB.clearAll().then(function() {
                        UI.toast('所有数据已清除', 'success');
                        UI.applyTheme('light');
                        loadSettings();
                        renderHouseList();
                        updateStorageDesc();
                        updateLegacyDesc();
                    }).catch(function(err) {
                        UI.toast('清除失败: ' + err.message, 'error');
                    });
                });
            });
        };
        document.getElementById('btn-legacy-clear').onclick = function() {
            var info = DB.getLegacyInfo();
            if (info.keys.length === 0) {
                UI.toast('没有需要清理的旧版数据', 'info');
                return;
            }
            var sizeMB = (info.bytes / 1024 / 1024).toFixed(2);
            UI.confirm('清除旧版数据', '检测到 ' + info.keys.length + ' 项旧版 localStorage 数据，约占用 ' +
                sizeMB + ' MB。清理后不影响当前数据，但旧版数据将无法恢复（如仍需保留请先备份）。确定清理？', function() {
                DB.clearLegacy().then(function(removed) {
                    UI.toast('已清理 ' + removed.length + ' 项旧版数据', 'success');
                    updateLegacyDesc();
                }).catch(function(err) {
                    UI.toast('清理失败: ' + err.message, 'error');
                });
            });
        };
        updateLegacyDesc();
        updateStorageDesc();
        bindCacheClear();
    }

    function formatBytes(bytes) {
        if (bytes == null) return '--';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + ' MB';
        return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
    }

    function updateStorageDesc() {
        var descEl = document.getElementById('storage-usage-desc');
        if (!descEl) return;
        descEl.textContent = '正在统计…';
        DB.getStorageUsage().then(function(info) {
            var parts = [];
            parts.push('已用 ' + formatBytes(info.total));
            if (info.quota) {
                parts.push('总可用 ' + formatBytes(info.quota));
                var pct = info.quota ? (info.total / info.quota * 100) : 0;
                parts.push('占用 ' + (pct < 0.1 ? '<0.1' : pct.toFixed(1)) + '%');
            }
            var d = info.detail || {};
            var sub = [];
            if (d.videoCount) sub.push('视频 ' + d.videoCount + ' 段 ' + formatBytes(d.videos));
            if (d.photoCount) sub.push('照片 ' + d.photoCount + ' 张 ' + formatBytes(d.photos));
            if (d.houseCount) sub.push('房源 ' + d.houseCount + ' 个 ' + formatBytes(d.houses));
            if (d.noteCount) sub.push('记事 ' + d.noteCount + ' 条 ' + formatBytes(d.notes));
            descEl.textContent = parts.join(' · ') + (sub.length ? '\n' + sub.join(' · ') : '');
        }).catch(function() {
            descEl.textContent = '统计失败';
        });
    }

    function updateLegacyDesc() {
        var descEl = document.getElementById('legacy-data-desc');
        if (!descEl) return;
        var info = DB.getLegacyInfo();
        if (info.keys.length === 0) {
            descEl.textContent = '未检测到旧版 localStorage 数据';
        } else {
            var sizeMB = (info.bytes / 1024 / 1024).toFixed(2);
            descEl.textContent = '检测到 ' + info.keys.length + ' 项旧版数据，约占用 ' + sizeMB + ' MB，清理不影响当前数据';
        }
    }

    function bindCacheClear() {
        document.getElementById('btn-cache-clear').onclick = function() {
            UI.confirm('清除缓存', '将清除离线缓存并强制重新加载最新版本，本地数据不受影响。', function() {
                var tasks = [];
                if ('serviceWorker' in navigator) {
                    tasks.push(navigator.serviceWorker.getRegistrations().then(function(regs) {
                        return Promise.all(regs.map(function(r) { return r.unregister(); }));
                    }).catch(function() {}));
                }
                if (window.caches && caches.keys) {
                    tasks.push(caches.keys().then(function(keys) {
                        return Promise.all(keys.map(function(k) { return caches.delete(k); }));
                    }).catch(function() {}));
                }
                Promise.all(tasks).then(function() {
                    UI.toast('缓存已清除，正在重新加载', 'success');
                    setTimeout(function() { forceReload(); }, 600);
                });
            });
        };
    }

    var CACHE_BUST_ASSETS = [
        './',
        'css/remixicon.css',
        'css/variables.css',
        'css/base.css',
        'css/components.css',
        'css/home.css',
        'css/settings.css',
        'css/app.css',
        'js/db.js',
        'js/photo.js',
        'js/ui.js',
        'js/app.js',
        'manifest.json'
    ];

    function forceReload() {
        if (!window.fetch) {
            location.reload();
            return;
        }
        var jobs = CACHE_BUST_ASSETS.map(function(url) {
            return fetch(url, { cache: 'reload' }).catch(function() {});
        });
        Promise.all(jobs).then(function() {
            location.reload();
        }).catch(function() {
            location.reload();
        });
    }

    function handlePhotoFiles(files) {
        var promises = [];
        for (var i = 0; i < files.length; i++) {
            promises.push(PhotoUtil.process(files[i]).then(function(p) {
                p.houseId = currentHouseId;
                return DB.addPhoto(p);
            }));
        }
        Promise.all(promises).then(function() {
            UI.toast('照片已添加', 'success');
            renderHousePhotos();
        }).catch(function(err) { UI.toast(err.message, 'error'); });
    }

    function flushHouseDetailNotes() {
        if (notesAutoSaveTimer) { clearTimeout(notesAutoSaveTimer); notesAutoSaveTimer = null; }
        saveHouseDetailNotes();
    }

    function saveHouseDetailNotes() {
        if (!currentHouseId) return;
        if (!isHouseDetailOpen()) return;
        var notesEl = document.getElementById('house-notes');
        if (!notesEl) return;
        var notes = notesEl.value;
        var houseId = currentHouseId;
        DB.getHouse(houseId).then(function(h) {
            if (!h || h.id !== houseId) return;
            h.notes = notes;
            DB.putHouse(h);
        });
    }


    function requestPersist() {
        if (navigator.storage && navigator.storage.persist) {
            navigator.storage.persist().catch(function() {});
        }
    }

    document.addEventListener('DOMContentLoaded', function() {
        UI.bindConfirmModal();
        NAV = document.getElementById('bottom-nav');
        var houseListEl = document.getElementById('house-list');
        if (houseListEl) houseListEl.addEventListener('scroll', updateHouseListFade, { passive: true });
        var noteListEl = document.getElementById('note-list');
        if (noteListEl) noteListEl.addEventListener('scroll', updateNoteListFade, { passive: true });
        requestPersist();
        initNav();
        DB.open().then(function() {
            loadSettings();
            renderHouseList();
            DB.migrateVideoBlobs();
        }).catch(function(err) {
            UI.toast('数据库初始化失败: ' + err.message, 'error');
        });
    });
})();
