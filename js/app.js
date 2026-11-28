window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    var currentHouseId = null;
    var currentPhotos = [];

    var _pendingLongPress = null;

    function $(id) { return document.getElementById(id); }

    function bindAll() {
        $('.bottom-nav .nav-item').forEach(function(btn) {
            btn.addEventListener('click', function() {
                ns.ui.switchTab(btn.dataset.tab);
                if (btn.dataset.tab === 'houses') renderHouseList();
                if (btn.dataset.tab === 'checklist') renderChecklistTab();
                if (btn.dataset.tab === 'settings') renderSettings();
            });
        });

        $('btn-refresh-pos').addEventListener('click', function() {
            refreshCurrentPos();
        });

        $('btn-add-house').addEventListener('click', function() {
            openHouseEditModal(null);
        });

        $('input-house-search').addEventListener('input', renderHouseList);
        $('select-house-status').addEventListener('change', renderHouseList);

        $('btn-detail-back').addEventListener('click', function() {
            currentHouseId = null;
            ns.ui.goPage('page-houses');
            ns.ui.switchTab('houses');
            renderHouseList();
        });

        $('btn-detail-edit').addEventListener('click', function() {
            if (currentHouseId) openHouseEditModal(currentHouseId);
        });

        $('btn-detail-delete').addEventListener('click', function() {
            if (!currentHouseId) return;
            ns.ui.confirm('确定删除这套房源？相关照片、打卡、清单都会被清除。', '删除房源').then(function(ok) {
                if (!ok) return;
                ns.db.deletePhotosByHouse(currentHouseId);
                ns.db.deleteCheckinsByHouse(currentHouseId);
                ns.db.deleteListsByHouse(currentHouseId);
                ns.db.deleteHouse(currentHouseId).then(function() {
                    ns.ui.toast('已删除', 'success');
                    ns.ui.goPage('page-houses');
                    ns.ui.switchTab('houses');
                    currentHouseId = null;
                    renderHouseList();
                });
            });
        });

        $('btn-detail-pos-refresh').addEventListener('click', function() {
            if (!currentHouseId) return;
            ns.ui.toast('正在定位...', 'info');
            ns.geo.getCurrentPosition().then(function(pos) {
                return ns.db.getHouse(currentHouseId).then(function(h) {
                    h.lat = pos.lat; h.lng = pos.lng; h.accuracy = pos.accuracy; h.viewTime = Date.now();
                    return ns.db.putHouse(h);
                });
            }).then(function() {
                ns.ui.toast('定位成功', 'success');
                renderHouseDetail(currentHouseId);
            }).catch(function(err) {
                ns.ui.toast('定位失败：' + (err.message || err.code), 'error');
            });
        });

        $('btn-detail-pos-open').addEventListener('click', function() {
            if (!currentHouseId) return;
            ns.db.getHouse(currentHouseId).then(function(h) {
                if (!h || h.lat == null) { ns.ui.toast('未设置位置', 'warning'); return; }
                window.open(ns.geo.mapsUrl(h.lat, h.lng, h.name || '房源'), '_blank');
            });
        });

        $('btn-detail-checkin').addEventListener('click', function() {
            if (!currentHouseId) return;
            ns.ui.toast('正在打卡...', 'info');
            ns.geo.getCurrentPosition().then(function(pos) {
                return ns.db.addCheckin({
                    houseId: currentHouseId,
                    lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy
                });
            }).then(function() {
                ns.ui.toast('打卡成功', 'success');
                renderHouseDetail(currentHouseId);
            }).catch(function(err) {
                ns.ui.toast('打卡失败：' + (err.message || err.code), 'error');
            });
        });

        $('btn-cl-from-template').addEventListener('click', function() {
            if (!currentHouseId) return;
            ns.db.getListsByHouse(currentHouseId).then(function(lists) {
                if (lists && lists.length > 0) {
                    return ns.ui.confirm('该房源已有清单，再复制一份会新增。继续？', '复制模板');
                }
                return true;
            }).then(function(ok) {
                if (!ok) return;
                return ns.checklist.copyTemplateToHouse(currentHouseId);
            }).then(function(newList) {
                if (!newList) return;
                ns.ui.toast('已从默认模板复制', 'success');
                renderHouseDetail(currentHouseId);
            }).catch(function(err) {
                ns.ui.toast('复制失败', 'error');
            });
        });

        $('btn-cl-from-paste').addEventListener('click', function() {
            $('modal-paste-checklist').classList.remove('hidden');
            $('modal-paste-text').value = '';
            setTimeout(function() { $('modal-paste-text').focus(); }, 200);
        });

        $('btn-modal-paste-read').addEventListener('click', function() {
            if (navigator.clipboard && navigator.clipboard.readText) {
                navigator.clipboard.readText().then(function(t) {
                    $('modal-paste-text').value = t;
                }).catch(function() { ns.ui.toast('无剪贴板权限', 'error'); });
            } else {
                ns.ui.toast('当前浏览器不支持', 'warning');
            }
        });

        $('btn-modal-paste-cancel').addEventListener('click', function() {
            $('modal-paste-checklist').classList.add('hidden');
        });

        $('btn-modal-paste-ok').addEventListener('click', function() {
            var text = $('modal-paste-text').value;
            $('modal-paste-checklist').classList.add('hidden');
            if (!text.trim()) { ns.ui.toast('没有文本', 'warning'); return; }
            if (!currentHouseId) return;
            ns.checklist.createListFromText(currentHouseId, '粘贴清单', text).then(function() {
                ns.ui.toast('已生成', 'success');
                renderHouseDetail(currentHouseId);
            });
        });

        $('btn-cl-add-item').addEventListener('click', function() {
            if (!currentHouseId) return;
            ns.db.getListsByHouse(currentHouseId).then(function(lists) {
                if (lists.length === 0) {
                    return ns.checklist.createEmptyList(currentHouseId, '看房清单').then(function(l) {
                        lists.push(l); return lists;
                    });
                }
                return lists;
            }).then(function(lists) {
                var target = lists[lists.length - 1];
                var newItem = { id: ns.checklist.genItemId(), text: '新项', state: 'none' };
                target.items = target.items || [];
                target.items.push(newItem);
                return ns.db.putList(target);
            }).then(function() {
                renderHouseDetail(currentHouseId);
            });
        });

        $('btn-notes-save').addEventListener('click', function() {
            if (!currentHouseId) return;
            var noteText = $('d-notes').value;
            ns.db.getHouse(currentHouseId).then(function(h) {
                h.note = noteText;
                return ns.db.putHouse(h);
            }).then(function() {
                ns.ui.toast('已保存', 'success');
            });
        });

        $('btn-edit-cancel').addEventListener('click', function() {
            $('modal-house-edit').classList.add('hidden');
        });

        $('btn-edit-save').addEventListener('click', saveHouseFromModal);

        $('btn-paste-split').addEventListener('click', function() {
            var text = $('textarea-paste').value;
            if (!text.trim()) { ns.ui.toast('请先粘贴文本', 'warning'); return; }
            var items = ns.checklist.splitTextToItems(text);
            if (items.length === 0) { ns.ui.toast('没解析出任何项', 'warning'); return; }
            ns.db.getTemplateList().then(function(tpl) {
                if (!tpl) {
                    return ns.checklist.ensureTemplate();
                }
                return tpl;
            }).then(function(tpl) {
                tpl.items = tpl.items || [];
                var maxOrder = (tpl.items.length > 0) ? 1 : 0;
                items.forEach(function(it) {
                    it.order = ++maxOrder;
                });
                tpl.items = tpl.items.concat(items);
                return ns.db.putList(tpl);
            }).then(function() {
                $('textarea-paste').value = '';
                ns.ui.toast('已添加 ' + items.length + ' 项', 'success');
                renderTemplateChecklist();
            });
        });

        $('btn-paste-read').addEventListener('click', function() {
            if (navigator.clipboard && navigator.clipboard.readText) {
                navigator.clipboard.readText().then(function(t) {
                    $('textarea-paste').value = t;
                }).catch(function() { ns.ui.toast('无剪贴板权限', 'error'); });
            } else {
                ns.ui.toast('当前浏览器不支持', 'warning');
            }
        });

        $('btn-template-add').addEventListener('click', function() {
            ns.db.getTemplateList().then(function(tpl) {
                tpl.items = tpl.items || [];
                tpl.items.push({ id: ns.checklist.genItemId(), text: '新项', state: 'none' });
                return ns.db.putList(tpl);
            }).then(function() { renderTemplateChecklist(); });
        });

        $('.checklist-tabs').forEach(function(tab) {
            tab.addEventListener('click', function() {
                var name = tab.dataset.clTab;
                document.querySelectorAll('.checklist-tab').forEach(function(t) {
                    t.classList.toggle('active', t === tab);
                });
                document.querySelectorAll('.cl-tab-pane').forEach(function(p) {
                    p.classList.toggle('active', p.id === 'cl-tab-' + name);
                });
                if (name === 'houses') renderHouseListInChecklistTab();
            });
        });

        $('btn-get-pos').addEventListener('click', refreshCurrentPos);

        document.querySelectorAll('.theme-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                var t = btn.dataset.theme;
                ns.ui.applyTheme(t);
                ns.storage.setTheme(t);
            });
        });

        $('input-rating-dim').addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); $('btn-rating-add').click(); }
        });

        $('btn-rating-add').addEventListener('click', function() {
            var v = $('input-rating-dim').value.trim();
            if (!v) return;
            if (ns.storage.addRatingDim(v)) {
                $('input-rating-dim').value = '';
                renderSettings();
            } else {
                ns.ui.toast('已存在或添加失败', 'warning');
            }
        });

        $('btn-export').addEventListener('click', function() {
            ns.ui.toast('正在导出...', 'info');
            ns.db.exportAll().then(function(data) {
                var json = JSON.stringify(data, null, 2);
                var blob = new Blob([json], { type: 'application/json' });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = 'seehouse-' + new Date().toISOString().slice(0, 10) + '.json';
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(function() { URL.revokeObjectURL(url); }, 2000);
                ns.ui.toast('导出完成', 'success');
            }).catch(function(err) {
                ns.ui.toast('导出失败: ' + err.message, 'error');
            });
        });

        $('btn-import').addEventListener('click', function() {
            $('file-import').click();
        });

        $('file-import').addEventListener('change', function(e) {
            var f = e.target.files[0];
            if (!f) return;
            var reader = new FileReader();
            reader.onload = function() {
                try {
                    var data = JSON.parse(reader.result);
                    ns.ui.confirm('导入会先清空现有数据，继续？', '导入').then(function(ok) {
                        if (!ok) { $('file-import').value = ''; return; }
                        ns.db.importAll(data).then(function() {
                            return ns.checklist.ensureTemplate();
                        }).then(function() {
                            ns.ui.toast('导入完成', 'success');
                            $('file-import').value = '';
                            ns.ui.switchTab('houses');
                            renderHouseList();
                        }).catch(function(err) {
                            ns.ui.toast('导入失败: ' + err.message, 'error');
                        });
                    });
                } catch (err) {
                    ns.ui.toast('文件解析失败', 'error');
                }
            };
            reader.readAsText(f);
        });

        $('btn-clear-all').addEventListener('click', function() {
            ns.ui.confirm('⚠️ 真的全部清空？房源/照片/清单/定位/模板 全部没了', '清空全部').then(function(ok) {
                if (!ok) return;
                ns.db.clearAll().then(function() {
                    return ns.checklist.ensureTemplate();
                }).then(function() {
                    ns.ui.toast('已清空', 'success');
                    ns.ui.switchTab('houses');
                    renderHouseList();
                });
            });
        });

        $('btn-photo-close').addEventListener('click', closePhotoViewer);
        $('btn-photo-prev').addEventListener('click', function() { stepPhoto(-1); });
        $('btn-photo-next').addEventListener('click', function() { stepPhoto(1); });
    }

    function refreshCurrentPos() {
        ns.ui.toast('正在定位...', 'info');
        ns.geo.getCurrentPosition().then(function(pos) {
            ns.storage.setCurrentPosCache(pos);
            renderCurrentPosText(pos);
            ns.ui.toast('定位成功', 'success');
        }).catch(function(err) {
            renderCurrentPosText(null);
            ns.ui.toast('定位失败：' + (err.message || (err.code === 1 ? '用户拒绝' : '位置不可用')), 'error');
        });
    }

    function renderCurrentPosText(pos) {
        var el = $('current-pos-text');
        if (!el) return;
        if (!pos) {
            var cached = ns.storage.getCurrentPosCache();
            if (cached) {
                el.textContent = ns.geo.formatCoord(cached.lat, cached.lng) + ' (缓存, 精度±' + Math.round(cached.accuracy) + 'm)';
            } else {
                el.textContent = '未定位';
            }
        } else {
            el.textContent = ns.geo.formatCoord(pos.lat, pos.lng) + ' (精度±' + Math.round(pos.accuracy) + 'm)';
        }
    }

    function renderHouseList() {
        var keyword = ($('input-house-search').value || '').trim();
        var status = $('select-house-status').value;
        var container = $('house-list');
        var empty = $('house-empty');
        container.innerHTML = '';

        ns.db.getAllHouses().then(function(houses) {
            var cached = ns.storage.getCurrentPosCache();
            var filtered = houses.filter(function(h) {
                if (keyword) {
                    var k = keyword.toLowerCase();
                    if ((h.name || '').toLowerCase().indexOf(k) === -1 &&
                        (h.address || '').toLowerCase().indexOf(k) === -1) return false;
                }
                if (status && h.status !== status) return false;
                return true;
            });

            if (filtered.length === 0) {
                empty.classList.remove('hidden');
                return;
            }
            empty.classList.add('hidden');

            filtered.forEach(function(h) {
                ns.db.getPhotosByHouse(h.id).then(function(photos) {
                    var distance = null;
                    if (cached && h.lat != null) {
                        distance = ns.geo.haversine(cached.lat, cached.lng, h.lat, h.lng);
                    }
                    var card = document.createElement('div');
                    card.className = 'house-card';
                    var coverPhoto = photos.find(function(p) { return p.id === h.coverPhotoId; }) || photos[0];
                    var coverHtml = '';
                    if (coverPhoto) {
                        ns.photo.blobToDataURL(coverPhoto.blob).then(function(url) {
                            var img = coverHtml.querySelector('img');
                            if (img) img.src = url;
                        });
                    }
                    card.innerHTML =
                        '<div class="house-cover">' + (coverPhoto ? '<img alt="">' : '🏠') + '</div>' +
                        '<div class="house-info">' +
                            '<div class="house-name">' + (h.name || '未命名房源') + '</div>' +
                            '<div class="house-address">' + (h.address || '') + '</div>' +
                            '<div class="house-meta">' +
                                (h.layout ? '<span>' + h.layout + '</span>' : '') +
                                (h.area ? '<span>' + h.area + '㎡</span>' : '') +
                                (h.price ? '<span>' + h.price + '</span>' : '') +
                                (distance != null ? '<span>📍 ' + ns.geo.formatDistance(distance) + '</span>' : '') +
                            '</div>' +
                            '</div>' +
                            '<span class="house-status house-status-' + (h.status || 'todo') + '">' + (ns.ui.statusLabel[h.status] || '待看') + '</span>';
                    if (coverPhoto) {
                        ns.photo.blobToDataURL(coverPhoto.blob).then(function(url) {
                            card.querySelector('.house-cover img').src = url;
                        });
                    }
                    card.addEventListener('click', function() { openHouseDetail(h.id); });
                    container.appendChild(card);
                });
            });
        });
    }

    function openHouseDetail(id) {
        currentHouseId = id;
        ns.ui.goPage('page-house-detail');
        renderHouseDetail(id);
    }

    function renderHouseDetail(id) {
        ns.db.getHouse(id).then(function(h) {
            $('detail-title').textContent = h.name || '房源详情';

            $('d-name').textContent = h.name || '-';
            $('d-address').textContent = h.address || '-';
            $('d-layout').textContent = h.layout || '-';
            $('d-area').textContent = h.area ? h.area + '㎡' : '-';
            $('d-price').textContent = h.price || '-';
            $('d-floor').textContent = h.floor || '-';
            $('d-contact').textContent = h.contact || '-';
            $('d-viewtime').textContent = h.viewTime ? ns.ui.fmtDate(h.viewTime) : '-';
            $('d-status').textContent = ns.ui.statusLabel[h.status] || '待看';

            if (h.lat != null) {
                $('d-pos-text').textContent = ns.geo.formatCoord(h.lat, h.lng) + ' (精度±' + Math.round(h.accuracy || 0) + 'm)';
            } else {
                $('d-pos-text').textContent = '未定位';
            }

            return Promise.all([
                ns.db.getCheckinsByHouse(id),
                ns.db.getPhotosByHouse(id),
                ns.db.getListsByHouse(id)
            ]).then(function(res) {
                var checkins = res[0], photos = res[1], lists = res[2];
                renderCheckins(checkins);
                renderPhotosGrid(photos, h);
                renderRatings(h);
                renderHouseChecklistsInDetail(lists);
                $('d-notes').value = h.note || '';
            });
        });
    }

    function renderCheckins(checkins) {
        var el = $('d-checkins');
        el.innerHTML = '';
        if (!checkins || checkins.length === 0) {
            el.innerHTML = '<div style="font-size:var(--font-sm);color:var(--text-tertiary)">暂无打卡记录</div>';
            return;
        }
        checkins.forEach(function(c) {
            var item = document.createElement('div');
            item.className = 'checkin-item';
            item.innerHTML =
                '<span class="checkin-time">' + ns.ui.fmtDate(c.createdAt) + '</span>' +
                '<span class="checkin-coord">' + ns.geo.formatCoord(c.lat, c.lng) + '</span>';
            el.appendChild(item);
        });
    }

    function renderPhotosGrid(photos, house) {
        currentPhotos = photos || [];
        var grid = $('d-photos');
        grid.innerHTML = '';
        if (!photos || photos.length === 0) {
            grid.innerHTML = '<div style="font-size:var(--font-sm);color:var(--text-tertiary);padding:16px;text-align:center;grid-column:1/-1">暂无照片</div>';
        }
        (photos || []).forEach(function(p) {
            var tile = document.createElement('div');
            tile.className = 'photo-tile';
            var isCover = house.coverPhotoId === p.id;
            tile.innerHTML =
                '<img alt="">' +
                '<div class="photo-actions">' +
                    '<button data-act="cover" title="设为封面">' + (isCover ? '⭐' : '★') + '</button>' +
                    '<button data-act="delete" title="删除">🗑</button>' +
                '</div>';
            ns.photo.blobToDataURL(p.blob).then(function(url) {
                tile.querySelector('img').src = url;
            });

            var longPressTimer = null;
            tile.addEventListener('touchstart', function(e) {
                longPressTimer = setTimeout(function() {
                    tile.classList.add('pressed');
                    e.preventDefault();
                }, 500);
            }, { passive: true });
            tile.addEventListener('touchend', function() {
                if (longPressTimer) clearTimeout(longPressTimer);
            });
            tile.addEventListener('touchmove', function() {
                if (longPressTimer) clearTimeout(longPressTimer);
            });
            tile.addEventListener('click', function(e) {
                if (tile.classList.contains('pressed')) {
                    tile.classList.remove('pressed');
                    return;
                }
                var target = e.target;
                var actBtn = target.closest('[data-act]');
                if (actBtn) {
                    e.stopPropagation();
                    handlePhotoAction(p, actBtn.dataset.act);
                    return;
                }
                openPhotoViewer(p.id);
            });
            grid.appendChild(tile);
        });
    }

    function handlePhotoAction(photo, act) {
        if (!currentHouseId) return;
        if (act === 'delete') {
            ns.ui.confirm('删除这张照片？', '删除照片').then(function(ok) {
                if (!ok) return;
                ns.db.deletePhoto(photo.id).then(function() {
                    return ns.db.getHouse(currentHouseId);
                }).then(function(h) {
                    if (h.coverPhotoId === photo.id) {
                        h.coverPhotoId = null;
                        return ns.db.putHouse(h);
                    }
                }).then(function() {
                    renderHouseDetail(currentHouseId);
                    ns.ui.toast('已删除', 'success');
                });
            });
        } else if (act === 'cover') {
            ns.db.getHouse(currentHouseId).then(function(h) {
                h.coverPhotoId = photo.id;
                return ns.db.putHouse(h);
            }).then(function() {
                ns.ui.toast('已设为封面', 'success');
                renderHouseDetail(currentHouseId);
            });
        }
    }

    function openPhotoViewer(id) {
        var idx = currentPhotos.findIndex(function(p) { return p.id === id; });
        if (idx === -1) return;
        var viewer = $('photo-viewer');
        viewer.classList.remove('hidden');
        var img = $('photo-viewer-img');
        ns.photo.blobToDataURL(currentPhotos[idx].blob).then(function(url) {
            img.src = url;
            img.dataset.index = idx;
        });
    }

    function stepPhoto(delta) {
        var viewer = $('photo-viewer');
        var img = $('photo-viewer-img');
        var idx = parseInt(img.dataset.index, 10) + delta;
        if (idx < 0 || idx >= currentPhotos.length) return;
        ns.photo.blobToDataURL(currentPhotos[idx].blob).then(function(url) {
            img.src = url;
            img.dataset.index = idx;
        });
    }

    function closePhotoViewer() {
        $('photo-viewer').classList.add('hidden');
    }

    document.addEventListener('DOMContentLoaded', function() {
        bindAll();

        document.addEventListener('click', function(e) {
            if (e.target.matches('[data-photo-capture]')) {
                var input = e.target;
                input.addEventListener('change', function() {
                    var file = input.files[0];
                    if (!file) return;
                    if (!currentHouseId) return;
                    ns.photo.compressImage(file, 1600, 0.8).then(function(blob) {
                        var rec = {
                            houseId: currentHouseId,
                            blob: blob,
                            width: blob._width || 0,
                            height: blob._height || 0
                        };
                        return ns.db.addPhoto(rec);
                    }).then(function() {
                        renderHouseDetail(currentHouseId);
                        ns.ui.toast('照片已添加', 'success');
                    }).catch(function(err) {
                        ns.ui.toast('处理失败：' + err.message, 'error');
                    }).finally(function() {
                        input.value = '';
                    });
                }, { once: true });
            }
        });

        renderRatingEventDelegate();
    });

    function renderRatingEventDelegate() {
        document.addEventListener('click', function(e) {
            var star = e.target.closest('.rating-star');
            if (!star) return;
            var row = star.closest('.rating-row');
            if (!row) return;
            var houseId = row.dataset.houseId;
            var dim = row.dataset.dim;
            if (!houseId || !dim) return;
            var val = parseInt(star.dataset.val, 10);
            ns.db.getHouse(houseId).then(function(h) {
                h.ratings = h.ratings || {};
                h.ratings[dim] = val;
                return ns.db.putHouse(h);
            }).then(function() {
                renderRatingsOnRow(row, val);
            });
        });
    }

    function renderRatings(house) {
        var container = $('d-ratings');
        container.innerHTML = '';
        var dims = ns.storage.getRatingDims();
        house.ratings = house.ratings || {};
        dims.forEach(function(dim) {
            var curVal = house.ratings[dim] || 0;
            var row = document.createElement('div');
            row.className = 'rating-row';
            row.dataset.houseId = house.id;
            row.dataset.dim = dim;
            row.innerHTML =
                '<span class="rating-name">' + dim + '</span>' +
                '<div class="rating-stars">' +
                    [1,2,3,4,5].map(function(n) {
                        return '<span class="rating-star' + (n <= curVal ? ' active' : '') + '" data-val="' + n + '">★</span>';
                    }).join('') +
                '</div>';
            container.appendChild(row);
        });
    }

    function renderRatingsOnRow(row, val) {
        row.querySelectorAll('.rating-star').forEach(function(s) {
            s.classList.toggle('active', parseInt(s.dataset.val, 10) <= val);
        });
    }

    function renderTemplateChecklist() {
        ns.db.getTemplateList().then(function(tpl) {
            var container = $('template-checklist');
            container.innerHTML = '';
            var items = tpl ? (tpl.items || []) : [];
            items.forEach(function(item) {
                container.appendChild(createListItemEl(item, function(newItem) {
                    tpl.items = tpl.items.map(function(it) {
                        return it.id === newItem.id ? newItem : it;
                    });
                    return ns.db.putList(tpl).then(function() { renderTemplateChecklist(); });
                }, function(itemId) {
                    tpl.items = tpl.items.filter(function(it) { return it.id !== itemId; });
                    return ns.db.putList(tpl).then(function() { renderTemplateChecklist(); });
                }));
            });
            if (items.length === 0) {
                container.innerHTML = '<div style="font-size:var(--font-sm);color:var(--text-tertiary);padding:16px;text-align:center">空。粘贴文本或点下方按钮添加</div>';
            }
        });
    }

    function createListItemEl(item, onChange, onDelete) {
        var wrap = document.createElement('div');
        wrap.className = 'cl-item';
        if (item.state === 'check') wrap.classList.add('cl-item-state-check');
        if (item.state === 'cross') wrap.classList.add('cl-item-state-cross');

        var leftRadio = document.createElement('div');
        leftRadio.className = 'cl-radio' + (item.state === 'check' ? ' cl-radio-state-check' : '');
        leftRadio.textContent = '✓';
        leftRadio.title = '打勾';

        var textSpan = document.createElement('span');
        textSpan.className = 'cl-text';
        textSpan.textContent = item.text;

        var rightRadio = document.createElement('div');
        rightRadio.className = 'cl-radio' + (item.state === 'cross' ? ' cl-radio-state-cross' : '');
        rightRadio.textContent = '✗';
        rightRadio.title = '打叉';

        var delBtn = document.createElement('button');
        delBtn.className = 'cl-delete';
        delBtn.textContent = '×';
        delBtn.title = '删除';

        leftRadio.addEventListener('click', function(e) {
            e.stopPropagation();
            var nextState = item.state === 'check' ? 'none' : 'check';
            onChange(Object.assign({}, item, { state: nextState }));
        });
        rightRadio.addEventListener('click', function(e) {
            e.stopPropagation();
            var nextState = item.state === 'cross' ? 'none' : 'cross';
            onChange(Object.assign({}, item, { state: nextState }));
        });
        textSpan.addEventListener('click', function() {
            textSpan.setAttribute('contenteditable', 'true');
            textSpan.focus();
            var range = document.createRange();
            range.selectNodeContents(textSpan);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        });
        textSpan.addEventListener('blur', function() {
            textSpan.removeAttribute('contenteditable');
            var newText = textSpan.textContent.trim();
            if (!newText) newText = '(空)';
            onChange(Object.assign({}, item, { text: newText }));
        });
        textSpan.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); textSpan.blur(); }
        });
        delBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            ns.ui.confirm('删除这一项？', '删除').then(function(ok) {
                if (!ok) return;
                onDelete(item.id);
            });
        });

        wrap.appendChild(leftRadio);
        wrap.appendChild(textSpan);
        wrap.appendChild(rightRadio);
        wrap.appendChild(delBtn);
        return wrap;
    }

    function renderHouseChecklistsInDetail(lists) {
        var container = $('d-checklists');
        container.innerHTML = '';
        var totalProgress = { done: 0, total: 0 };
        if (!lists || lists.length === 0) {
            container.innerHTML = '<div style="font-size:var(--font-sm);color:var(--text-tertiary);padding:8px 0">无清单。点上方"从默认模板复制"或"粘贴生成"</div>';
            $('d-checklist-progress').textContent = '0/0';
            return;
        }
        lists.forEach(function(list) {
            var section = document.createElement('div');
            section.className = 'house-checklist';
            var prog = ns.checklist.calcProgress(list.items || []);
            totalProgress.done += prog.done;
            totalProgress.total += prog.total;

            var head = document.createElement('div');
            head.className = 'house-checklist-head';
            head.innerHTML =
                '<span class="house-checklist-name" contenteditable="true">' + list.name + '</span>' +
                '<span class="house-cl-progress">' + prog.done + '/' + prog.total + '</span>' +
                '<div class="house-checklist-actions">' +
                    '<button title="删除清单">🗑</button>' +
                '</div>';
            var nameEl = head.querySelector('.house-checklist-name');
            nameEl.addEventListener('blur', function() {
                var newName = nameEl.textContent.trim() || '新清单';
                list.name = newName;
                ns.db.putList(list);
            });
            nameEl.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } });
            var delListBtn = head.querySelector('.house-checklist-actions button');
            delListBtn.addEventListener('click', function() {
                ns.ui.confirm('删除这份清单？', '删除清单').then(function(ok) {
                    if (!ok) return;
                    ns.db.deleteList(list.id).then(function() {
                        renderHouseDetail(currentHouseId);
                    });
                });
            });
            section.appendChild(head);

            var itemsDiv = document.createElement('div');
            itemsDiv.className = 'house-checklist-items';
            (list.items || []).forEach(function(item) {
                itemsDiv.appendChild(createListItemEl(item, function(newItem) {
                    list.items = list.items.map(function(it) {
                        return it.id === newItem.id ? newItem : it;
                    });
                    return ns.db.putList(list).then(function() { renderHouseDetail(currentHouseId); });
                }, function(itemId) {
                    list.items = list.items.filter(function(it) { return it.id !== itemId; });
                    return ns.db.putList(list).then(function() { renderHouseDetail(currentHouseId); });
                }));
            });
            section.appendChild(itemsDiv);
            container.appendChild(section);
        });
        $('d-checklist-progress').textContent = totalProgress.done + '/' + totalProgress.total;
    }

    function renderChecklistTab() {
        var active = document.querySelector('.checklist-tab.active');
        if (!active || active.dataset.clTab === 'template') {
            renderTemplateChecklist();
        } else {
            renderHouseListInChecklistTab();
        }
    }

    function renderHouseListInChecklistTab() {
        var container = $('house-checklist-list');
        container.innerHTML = '';
        ns.db.getAllHouses().then(function(houses) {
            if (houses.length === 0) {
                container.innerHTML = '<div style="font-size:var(--font-sm);color:var(--text-tertiary);padding:32px;text-align:center">还没有房源</div>';
                return;
            }
            Promise.all(houses.map(function(h) {
                return ns.db.getListsByHouse(h.id).then(function(lists) {
                    return { house: h, lists: lists };
                });
            })).then(function(results) {
                results.forEach(function(r) {
                    if (!r.lists || r.lists.length === 0) return;
                    var group = document.createElement('div');
                    group.className = 'house-cl-group';
                    var progTotal = { done: 0, total: 0 };
                    r.lists.forEach(function(l) {
                        var p = ns.checklist.calcProgress(l.items);
                        progTotal.done += p.done;
                        progTotal.total += p.total;
                    });
                    var head = document.createElement('div');
                    head.className = 'house-cl-head';
                    head.innerHTML =
                        '<span class="house-cl-name">' + (r.house.name || '未命名') + '</span>' +
                        '<span class="house-cl-progress">' + progTotal.done + '/' + progTotal.total + '</span>';
                    head.addEventListener('click', function() {
                        openHouseDetail(r.house.id);
                    });
                    group.appendChild(head);
                    container.appendChild(group);
                });
                if (container.children.length === 0) {
                    container.innerHTML = '<div style="font-size:var(--font-sm);color:var(--text-tertiary);padding:32px;text-align:center">所有房源还没有清单</div>';
                }
            });
        });
    }

    function renderSettings() {
        renderRatingDims();
        renderCurrentPosText(ns.storage.getCurrentPosCache());
    }

    function renderRatingDims() {
        var container = $('rating-dimensions');
        container.innerHTML = '';
        var dims = ns.storage.getRatingDims();
        var DEFAULT_DIMS = ['采光', '噪音', '通勤', '装修'];
        dims.forEach(function(d) {
            var tag = document.createElement('span');
            tag.className = 'rating-dim-tag';
            tag.innerHTML = d;
            if (DEFAULT_DIMS.indexOf(d) === -1) {
                var delBtn = document.createElement('button');
                delBtn.textContent = '×';
                delBtn.title = '删除';
                delBtn.addEventListener('click', function() {
                    ns.storage.removeRatingDim(d);
                    renderRatingDims();
                    ns.ui.toast('已删除', 'success');
                });
                tag.appendChild(delBtn);
            }
            container.appendChild(tag);
        });
    }

    function openHouseEditModal(id) {
        var modal = $('modal-house-edit');
        modal.classList.remove('hidden');
        var fillDefaults = function() {
            $('e-name').value = '';
            $('e-address').value = '';
            $('e-layout').value = '';
            $('e-area').value = '';
            $('e-price').value = '';
            $('e-floor').value = '';
            $('e-contact').value = '';
            $('e-viewtime').value = '';
            $('e-status').value = 'todo';
        };
        if (!id) {
            fillDefaults();
            var cachedPos = ns.storage.getCurrentPosCache();
            if (cachedPos) {
                window._editLatLng = { lat: cachedPos.lat, lng: cachedPos.lng, accuracy: cachedPos.accuracy };
            } else {
                window._editLatLng = null;
            }
            window._editingHouseId = null;
            return;
        }
        ns.db.getHouse(id).then(function(h) {
            $('e-name').value = h.name || '';
            $('e-address').value = h.address || '';
            $('e-layout').value = h.layout || '';
            $('e-area').value = h.area || '';
            $('e-price').value = h.price || '';
            $('e-floor').value = h.floor || '';
            $('e-contact').value = h.contact || '';
            $('e-viewtime').value = h.viewTime ? ns.ui.fmtDateTimeLocal(h.viewTime) : '';
            $('e-status').value = h.status || 'todo';
            window._editLatLng = h.lat != null ? { lat: h.lat, lng: h.lng, accuracy: h.accuracy } : null;
            window._editingHouseId = id;
        });
    }

    function saveHouseFromModal() {
        var name = $('e-name').value.trim();
        if (!name) { ns.ui.toast('请填写小区名', 'warning'); return; }

        var rawArea = $('e-area').value.trim();
        var parsedArea = rawArea ? parseFloat(rawArea) || rawArea : '';
        var rawViewtime = $('e-viewtime').value;

        var data = {
            name: name,
            address: $('e-address').value.trim(),
            layout: $('e-layout').value.trim(),
            area: parsedArea,
            price: $('e-price').value.trim(),
            floor: $('e-floor').value.trim(),
            contact: $('e-contact').value.trim(),
            viewTime: rawViewtime ? new Date(rawViewtime).getTime() : null,
            status: $('e-status').value,
            lat: window._editLatLng ? window._editLatLng.lat : null,
            lng: window._editLatLng ? window._editLatLng.lng : null,
            accuracy: window._editLatLng ? window._editLatLng.accuracy : null
        };

        var savePromise;
        if (window._editingHouseId) {
            data.id = window._editingHouseId;
            savePromise = ns.db.getHouse(data.id).then(function(existing) {
                data.coverPhotoId = existing.coverPhotoId;
                data.ratings = existing.ratings || {};
                data.note = existing.note || '';
                data.createdAt = existing.createdAt;
                return ns.db.putHouse(data);
            });
        } else {
            savePromise = ns.db.addHouse(data).then(function(newId) {
                return ns.checklist.copyTemplateToHouse(newId).catch(function() {});
            });
        }

        savePromise.then(function() {
            $('modal-house-edit').classList.add('hidden');
            ns.ui.toast('已保存', 'success');
            if (currentHouseId) {
                renderHouseDetail(currentHouseId);
            } else {
                ns.ui.goPage('page-houses');
                ns.ui.switchTab('houses');
                renderHouseList();
            }
        }).catch(function(err) {
            ns.ui.toast('保存失败: ' + err.message, 'error');
        });
    }

    function init() {
        var theme = ns.storage.getTheme();
        ns.ui.applyTheme(theme);
        ns.checklist.ensureTemplate().then(function() {
            renderHouseList();
        });
    }

    init();
})(window.SeeHouse);