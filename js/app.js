(function() {
    var currentHouseId = null;
    var currentNoteId = null;
    var isEditMode = false;
    var defaultRatings = ['采光', '噪音', '通勤', '装修', '户型'];
    var defaultChecklist = ['采光通风', '南北通透', '电梯情况', '周边配套', '交通便利', '房屋装修', '墙面地面', '水电设施'];

    function loadSettings() {
        DB.getSetting('theme').then(function(theme) {
            UI.applyTheme(theme || 'light');
        });
        DB.getSetting('defaultChecklist').then(function(items) {
            if (!items) {
                items = defaultChecklist.map(function(t) { return { id: UI.genId('c_'), text: t, state: null }; });
                DB.setSetting('defaultChecklist', items);
            }
            renderDefaultChecklist(items);
        });
        DB.getSetting('defaultRatings').then(function(items) {
            if (!items) {
                items = defaultRatings.map(function(t) { return { id: UI.genId('r_'), name: t, value: 0 }; });
                DB.setSetting('defaultRatings', items);
            }
        });
    }

    function renderHouseList() {
        var listEl = document.getElementById('house-list');
        var keyword = document.getElementById('input-home-search').value.trim().toLowerCase();
        DB.getAllHouses().then(function(houses) {
            houses.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
            if (keyword) {
                houses = houses.filter(function(h) {
                    return (h.name || '').toLowerCase().indexOf(keyword) !== -1 ||
                           (h.address || '').toLowerCase().indexOf(keyword) !== -1;
                });
            }
            listEl.innerHTML = '';
            if (houses.length === 0) {
                listEl.appendChild(UI.empty(keyword ? '没有匹配的房源' : '还没有房源，点击右上角添加'));
                return;
            }
            houses.forEach(function(h) {
                var card = document.createElement('div');
                card.className = 'house-card';
                var thumbHtml = '<i class="ri-home-smile-line"></i>';
                DB.getPhotosByHouse(h.id).then(function(photos) {
                    if (photos.length > 0) {
                        thumbHtml = '<div class="house-card-thumb" style="background-image:url(\'' + photos[0].data + '\')"></div>';
                    } else {
                        thumbHtml = '<div class="house-card-thumb">' + thumbHtml + '</div>';
                    }
                    card.innerHTML = thumbHtml +
                        '<div class="house-card-info">' +
                            '<div class="house-card-name">' + (h.name || '未命名房源') + '</div>' +
                            '<div class="house-card-meta">' + (h.type || '') + (h.area ? h.area + '㎡' : '') + (h.price ? ' ' + h.price + '万' : '') + '</div>' +
                        '</div>' +
                        '<i class="ri-arrow-right-s-line house-card-arrow"></i>';
                    card.onclick = function() { openHouseDetail(h.id); };
                    listEl.appendChild(card);
                });
            });
        });
    }

    function renderDefaultChecklist(items) {
        items = items || [];
        var container = document.getElementById('default-checklist');
        container.innerHTML = '';
        items.forEach(function(item) {
            container.appendChild(createChecklistRow(item, true));
        });
        updateChecklistToolbar(container);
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

    function bindChecklistToolbar(toolbarId, listId, isTemplate) {
        var toolbar = document.getElementById(toolbarId);
        if (!toolbar) return;
        var itemsContainer = document.getElementById(listId);
        var allCb = toolbar.querySelector('.checklist-all-cb');
        var delBtn = toolbar.querySelector('.checklist-batch-del');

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
                DB.getSetting('defaultChecklist').then(function(items) {
                    items = (items || []).filter(function(it) { return ids.indexOf(it.id) === -1; });
                    DB.setSetting('defaultChecklist', items);
                    renderDefaultChecklist(items);
                });
            });
        };
    }

    function createChecklistRow(item, isTemplate, house) {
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
            textSpan.ondblclick = function() { startEditText(textSpan, item); };
        }
        row.appendChild(textSpan);

        if (!isTemplate) {
            var btns = document.createElement('div');
            btns.className = 'checklist-btns';

            var checkBtn = document.createElement('button');
            checkBtn.className = 'check-state-btn' + (item.state === 'done' ? ' check' : '');
            checkBtn.innerHTML = item.state === 'done' ? '<i class="ri-check-line"></i>' : '<i class="ri-checkbox-blank-circle-line"></i>';
            checkBtn.title = '通过';
            checkBtn.onclick = function() { setChecklistState(house, item.id, 'done'); };

            var failBtn = document.createElement('button');
            failBtn.className = 'check-state-btn' + (item.state === 'fail' ? ' fail' : '');
            failBtn.innerHTML = item.state === 'fail' ? '<i class="ri-close-line"></i>' : '<i class="ri-checkbox-blank-circle-line"></i>';
            failBtn.title = '不通过';
            failBtn.onclick = function() { setChecklistState(house, item.id, 'fail'); };

            btns.appendChild(checkBtn);
            btns.appendChild(failBtn);
            row.appendChild(btns);
        }

        if (isTemplate) {
            var delBtn = document.createElement('button');
            delBtn.className = 'checklist-del';
            delBtn.innerHTML = '<i class="ri-delete-bin-line"></i>';
            delBtn.title = '删除';
            delBtn.onclick = function() {
                UI.confirm('删除', '确定删除「' + item.text + '」？所有房源的该项都会同步删除。', function() {
                    DB.getSetting('defaultChecklist').then(function(items) {
                        items = (items || []).filter(function(i) { return i.id !== item.id; });
                        DB.setSetting('defaultChecklist', items);
                        renderDefaultChecklist(items);
                    });
                });
            };
            row.appendChild(delBtn);
        }

        return row;
    }

    function setChecklistState(house, itemId, state) {
        if (!house) return;
        house.checklistStates = house.checklistStates || {};
        house.checklistStates[itemId] = house.checklistStates[itemId] === state ? null : state;
        DB.putHouse(house).then(function() {
            renderHouseChecklist();
        });
    }

    function startEditText(span, item) {
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'checklist-edit-input';
        input.value = item.text;
        span.parentNode.insertBefore(input, span);
        span.style.display = 'none';
        input.focus();
        input.select();
        function finish() {
            item.text = input.value.trim() || item.text;
            span.textContent = item.text;
            span.style.display = '';
            input.remove();
            DB.getSetting('defaultChecklist').then(function(items) {
                DB.setSetting('defaultChecklist', items);
            });
        }
        input.onblur = finish;
        input.onkeydown = function(e) {
            if (e.key === 'Enter') input.blur();
            else if (e.key === 'Escape') { input.value = item.text; input.blur(); }
        };
    }

    var NAV = null;
    function hideNav() { if (NAV) NAV.classList.add('hidden'); }
    function showNav() { if (NAV) NAV.classList.remove('hidden'); }

    function openHouseDetail(id) {
        currentHouseId = id;
        isEditMode = false;
        hideNav();
        document.getElementById('btn-house-edit').classList.remove('hidden');
        document.getElementById('btn-house-delete').classList.remove('hidden');
        document.getElementById('page-house-edit').classList.remove('active');
        UI.showPage('page-house-detail');
        renderHouseDetail();
    }

    function renderHouseDetail() {
        DB.getHouse(currentHouseId).then(function(h) {
            var titleEl = document.getElementById('house-detail-title');
            titleEl.textContent = h.name || '房源详情';

            var basic = document.getElementById('house-basic-info');
            basic.innerHTML = '';
            var fields = [
                { label: '名称', value: h.name },
                { label: '地址', value: h.address },
                { label: '户型', value: h.type },
                { label: '面积', value: h.area ? h.area + ' ㎡' : '' },
                { label: '价格', value: h.price ? h.price + ' 万' : '' },
                { label: '楼层', value: h.floor },
                { label: '装修', value: h.decoration }
            ];
            fields.forEach(function(f) {
                if (f.value) {
                    var row = document.createElement('div');
                    row.className = 'house-info-row';
                    row.innerHTML = '<span class="house-info-label">' + f.label + '</span><span class="house-info-value">' + f.value + '</span>';
                    basic.appendChild(row);
                }
            });

            document.getElementById('house-geo-text').textContent = h.geo ? (GeoUtil.format(h.geo) + ' (' + GeoUtil.formatTime(h.geo.timestamp) + ')') : '未获取';
            document.getElementById('house-checkin-text').textContent = h.checkin ? (GeoUtil.format(h.checkin) + ' (' + GeoUtil.formatTime(h.checkin.timestamp) + ')') : '未打卡';

            renderHousePhotos();
            renderHouseRatings(h.ratings || []);
            renderHouseChecklist();

            document.getElementById('house-notes').value = h.notes || '';
        });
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
                item.innerHTML = '<img src="' + p.data + '" alt=""><button class="house-photo-del"><i class="ri-close-line"></i></button>';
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

    function renderHouseRatings(ratings) {
        var h = getCurrentHouse();
        ratings = ratings || h.ratings || [];
        var container = document.getElementById('house-ratings');
        container.innerHTML = '';
        if (ratings.length === 0) {
            DB.getSetting('defaultRatings').then(function(defaults) {
                if (defaults && defaults.length > 0) {
                    ratings = defaults.map(function(d) { return { id: UI.genId('r_'), name: d.name, value: 0 }; });
                    h.ratings = ratings;
                    DB.putHouse(h);
                    renderHouseRatings(ratings);
                }
            });
            return;
        }
        ratings.forEach(function(r) {
            var item = document.createElement('div');
            item.className = 'rating-item';
            item.innerHTML =
                '<span class="rating-item-name">' + r.name + '</span>' +
                '<div class="rating-item-stars"></div>' +
                '<button class="rating-del"><i class="ri-delete-bin-line"></i></button>';
            var stars = item.querySelector('.rating-item-stars');
            for (var i = 1; i <= 5; i++) {
                var star = document.createElement('span');
                star.className = 'rating-star' + (i <= r.value ? ' active' : '');
                star.innerHTML = '<i class="ri-star-fill"></i>';
                star.onclick = (function(val) { return function() {
                    r.value = (r.value === val) ? 0 : val;
                    saveCurrentHouse();
                    renderHouseRatings(h.ratings);
                }; })(i);
                stars.appendChild(star);
            }
            item.querySelector('.rating-del').onclick = function() {
                UI.confirm('删除评分', '确定删除「' + r.name + '」？', function() {
                    h.ratings = h.ratings.filter(function(x) { return x.id !== r.id; });
                    saveCurrentHouse();
                    renderHouseRatings(h.ratings);
                });
            };
            container.appendChild(item);
        });
    }

    function renderHouseChecklist() {
        DB.getHouse(currentHouseId).then(function(h) {
            if (!h) return;
            DB.getSetting('defaultChecklist').then(function(defaults) {
                defaults = defaults || [];
                if (h.checklist && h.checklist.length) {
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
                var container = document.getElementById('house-checklist');
                container.innerHTML = '';
                if (items.length === 0) {
                    container.innerHTML = '<div class="checklist-empty">清单为空，请到「清单模板」页面添加</div>';
                    return;
                }
                items.forEach(function(item) {
                    container.appendChild(createChecklistRow(item, false, h));
                });
            });
        });
    }

    function getCurrentHouse() {
        return null;
    }

    function saveCurrentHouse() {}

    function openNewHouse() {
        currentHouseId = null;
        isEditMode = true;
        hideNav();
        document.getElementById('house-edit-title').textContent = '新建房源';
        ['input-house-name', 'input-house-address', 'input-house-type', 'input-house-area', 'input-house-price', 'input-house-floor', 'input-house-decoration'].forEach(function(id) {
            document.getElementById(id).value = '';
        });
        document.getElementById('page-house-detail').classList.remove('active');
        UI.showPage('page-house-edit');
    }

    function openEditHouse() {
        hideNav();
        DB.getHouse(currentHouseId).then(function(h) {
            isEditMode = true;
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
                DB.putHouse(h).then(function() {
                    UI.toast('已保存', 'success');
                    openHouseDetail(currentHouseId);
                    renderHouseList();
                });
            });
        } else {
            DB.getSetting('defaultRatings').then(function(defaultRt) {
                var newHouse = Object.assign({
                    id: UI.genId('h_'),
                    createdAt: Date.now(),
                    checklistStates: {},
                    ratings: (defaultRt || []).map(function(d) { return { id: UI.genId('r_'), name: d.name, value: 0 }; }),
                    geo: null, checkin: null, notes: ''
                }, data);
                DB.addHouse(newHouse).then(function() {
                    UI.toast('已创建', 'success');
                    currentHouseId = newHouse.id;
                    openHouseDetail(newHouse.id);
                    renderHouseList();
                });
            });
        }
    }

    function deleteCurrentHouse() {
        UI.confirm('删除房源', '确定删除此房源？所有照片和清单都会删除，无法恢复。', function() {
            DB.deleteHouse(currentHouseId).then(function() {
                UI.toast('已删除', 'success');
                currentHouseId = null;
                UI.showPage('page-home');
                renderHouseList();
            });
        });
    }

    function renderNoteList() {
        DB.getAllNotes().then(function(notes) {
            notes.sort(function(a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
            var listEl = document.getElementById('note-list');
            listEl.innerHTML = '';
            if (notes.length === 0) {
                listEl.appendChild(UI.empty('还没有记事，点击右上角添加'));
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
                    '<i class="ri-arrow-right-s-line note-card-arrow"></i>';
                card.onclick = function() { openNoteDetail(n.id); };
                listEl.appendChild(card);
            });
        });
    }

    function openNoteDetail(id) {
        currentNoteId = id;
        DB.getNote(id).then(function(n) {
            if (!n) return;
            document.getElementById('note-edit-title').textContent = n.title || '无标题';
            document.getElementById('input-note-title').value = n.title || '';
            document.getElementById('input-note-content').value = n.content || '';
            UI.showPage('page-note-edit');
        });
    }

    function openNewNote() {
        currentNoteId = null;
        document.getElementById('note-edit-title').textContent = '新建记事';
        document.getElementById('input-note-title').value = '';
        document.getElementById('input-note-content').value = '';
        UI.showPage('page-note-edit');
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
                    showNav();
                    UI.showPage('page-notes');
                    renderNoteList();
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
                currentNoteId = newNote.id;
                showNav();
                UI.showPage('page-notes');
                renderNoteList();
            });
        }
    }

    function initNav() {
        document.querySelectorAll('.nav-item').forEach(function(btn) {
            btn.onclick = function() {
                showNav();
                UI.switchTab(btn.dataset.page);
                if (btn.dataset.page === 'home') renderHouseList();
                if (btn.dataset.page === 'checklist') DB.getSetting('defaultChecklist').then(renderDefaultChecklist);
                if (btn.dataset.page === 'notes') renderNoteList();
            };
        });

        document.getElementById('btn-note-new').onclick = openNewNote;
        document.getElementById('btn-note-edit-back').onclick = function() {
            showNav();
            UI.showPage('page-notes');
            renderNoteList();
        };
        document.getElementById('btn-note-save').onclick = saveNote;

        document.getElementById('btn-house-new').onclick = openNewHouse;
        document.getElementById('btn-house-detail-back').onclick = function() {
            saveHouseDetailNotes();
            showNav();
            UI.showPage('page-home');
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

        document.querySelectorAll('.theme-btn').forEach(function(btn) {
            btn.onclick = function() {
                var theme = btn.dataset.theme;
                UI.applyTheme(theme);
                DB.setSetting('theme', theme);
            };
        });

        document.getElementById('btn-house-geo').onclick = function() {
            GeoUtil.get().then(function(geo) {
                DB.getHouse(currentHouseId).then(function(h) {
                    h.geo = geo;
                    DB.putHouse(h);
                    UI.toast('位置已保存', 'success');
                    document.getElementById('house-geo-text').textContent = GeoUtil.format(geo);
                });
            }).catch(function(err) { UI.toast(err.message, 'error'); });
        };
        document.getElementById('btn-house-checkin').onclick = function() {
            GeoUtil.get().then(function(geo) {
                DB.getHouse(currentHouseId).then(function(h) {
                    h.checkin = geo;
                    DB.putHouse(h);
                    UI.toast('打卡成功', 'success');
                    document.getElementById('house-checkin-text').textContent = GeoUtil.format(geo);
                });
            }).catch(function(err) { UI.toast(err.message, 'error'); });
        };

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

        document.getElementById('btn-checklist-paste').onclick = function() {
            var text = document.getElementById('input-paste-checklist').value;
            if (!text.trim()) { UI.toast('请先粘贴内容', 'error'); return; }
            var lines = text.split(/\r?\n/).map(function(l) { return l.trim(); }).filter(function(l) { return l; });
            DB.getSetting('defaultChecklist').then(function(items) {
                items = items || [];
                lines.forEach(function(t) {
                    items.push({ id: UI.genId('c_'), text: t, state: null });
                });
                DB.setSetting('defaultChecklist', items);
                document.getElementById('input-paste-checklist').value = '';
                renderDefaultChecklist(items);
                UI.toast('已添加 ' + lines.length + ' 项', 'success');
            });
        };
        document.getElementById('btn-checklist-add').onclick = function() {
            var input = document.getElementById('input-checklist-add');
            var text = input.value.trim();
            if (!text) return;
            DB.getSetting('defaultChecklist').then(function(items) {
                items = items || [];
                items.push({ id: UI.genId('c_'), text: text, state: null });
                DB.setSetting('defaultChecklist', items);
                input.value = '';
                renderDefaultChecklist(items);
            });
        };
        document.getElementById('input-checklist-add').addEventListener('keydown', function(e) {
            if (e.key === 'Enter') document.getElementById('btn-checklist-add').click();
        });

        bindChecklistToolbar('default-checklist-toolbar', 'default-checklist', true);

        document.getElementById('btn-rating-add').onclick = function() {
            var name = prompt('输入评分项名称', '');
            if (!name) return;
            DB.getHouse(currentHouseId).then(function(h) {
                h.ratings = h.ratings || [];
                h.ratings.push({ id: UI.genId('r_'), name: name.trim(), value: 0 });
                DB.putHouse(h);
                renderHouseRatings(h.ratings);
            });
        };

        document.getElementById('btn-data-export').onclick = function() {
            Promise.all([DB.getAllHouses(), DB.getAllPhotos(), DB.getAllNotes()]).then(function(results) {
                var data = { houses: results[0], photos: results[1], notes: results[2], exportAt: Date.now() };
                var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = 'seehouse-backup-' + UI.formatDate(Date.now()) + '.json';
                a.click();
                URL.revokeObjectURL(url);
                UI.toast('已导出', 'success');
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
                try {
                    var data = JSON.parse(ev.target.result);
                    if (!data.houses) throw new Error('文件格式不对');
                    UI.confirm('导入数据', '导入会覆盖现有数据，确定继续？', function() {
                        var promises = [];
                        data.houses.forEach(function(h) { promises.push(DB.putHouse(h)); });
                        (data.photos || []).forEach(function(p) { promises.push(DB.addPhoto(p)); });
                        (data.notes || []).forEach(function(n) { promises.push(DB.putNote(n)); });
                        Promise.all(promises).then(function() {
                            UI.toast('导入成功', 'success');
                            renderHouseList();
                        }).catch(function(err) { UI.toast('导入失败: ' + err.message, 'error'); });
                    });
                } catch (err) {
                    UI.toast('文件格式错误', 'error');
                }
            };
            reader.readAsText(file);
            e.target.value = '';
        };
        document.getElementById('btn-cache-clear').onclick = function() {
            UI.confirm('清除缓存', '确定清除PWA离线缓存？下次打开会重新加载。', function() {
                if ('serviceWorker' in navigator) {
                    navigator.serviceWorker.getRegistrations().then(function(regs) {
                        regs.forEach(function(r) { r.unregister(); });
                    });
                }
                caches.keys().then(function(keys) { keys.forEach(function(k) { caches.delete(k); }); });
                UI.toast('缓存已清除', 'success');
            });
        };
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

    function saveHouseDetailNotes() {
        if (!currentHouseId) return;
        var notes = document.getElementById('house-notes').value;
        DB.getHouse(currentHouseId).then(function(h) {
            h.notes = notes;
            DB.putHouse(h);
        });
    }

    function patchGetSet() {
        DB.getHouseOrig = DB.getHouse;
        DB.getHouse = function(id) {
            return DB.getHouseOrig(id).then(function(h) {
                if (h && h.id === currentHouseId) {
                    window._currentHouseData = h;
                }
                return h;
            });
        };
        getCurrentHouse = function() { return window._currentHouseData; };
        saveCurrentHouse = function() {
            if (!window._currentHouseData) return;
            DB.putHouse(window._currentHouseData);
        };
    }

    document.addEventListener('DOMContentLoaded', function() {
        UI.bindConfirmModal();
        NAV = document.getElementById('bottom-nav');
        DB.open().then(function() {
            patchGetSet();
            loadSettings();
            renderHouseList();
            initNav();
        }).catch(function(err) {
            UI.toast('数据库初始化失败: ' + err.message, 'error');
        });
    });
})();