var DB = (function() {
    var DB_NAME = 'seehouse';
    var DB_VERSION = 2;
    var STORES = ['houses', 'photos', 'notes', 'settings'];
    var _db = null;

    function open() {
        if (_db) return Promise.resolve(_db);
        return openAtVersion(DB_VERSION);
    }

    function openAtVersion(version) {
        return new Promise(function(resolve, reject) {
            if (!window.indexedDB) {
                reject(new Error('当前浏览器不支持 IndexedDB'));
                return;
            }
            var req = indexedDB.open(DB_NAME, version);
            req.onupgradeneeded = function() {
                var db = req.result;
                if (!db.objectStoreNames.contains('houses')) {
                    db.createObjectStore('houses', { keyPath: 'id' });
                }
                var photoStore;
                if (!db.objectStoreNames.contains('photos')) {
                    photoStore = db.createObjectStore('photos', { keyPath: 'id' });
                } else {
                    photoStore = req.transaction.objectStore('photos');
                }
                if (!photoStore.indexNames.contains('houseId')) {
                    photoStore.createIndex('houseId', 'houseId', { unique: false });
                }
                if (!db.objectStoreNames.contains('notes')) {
                    db.createObjectStore('notes', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings');
                }
            };
            req.onsuccess = function() {
                var db = req.result;
                var missing = STORES.filter(function(n) {
                    return !db.objectStoreNames.contains(n);
                });
                if (missing.length) {
                    var nextVersion = db.version + 1;
                    db.close();
                    resolve(openAtVersion(nextVersion));
                    return;
                }
                _db = db;
                resolve(_db);
            };
            req.onerror = function() {
                reject(req.error || new Error('数据库打开失败'));
            };
            req.onblocked = function() {
                reject(new Error('数据库被其他标签页占用，请关闭后重试'));
            };
        });
    }

    function run(storeName, mode, fn) {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var t, req;
                try {
                    t = db.transaction(storeName, mode);
                    req = fn(t.objectStore(storeName));
                } catch(e) {
                    reject(e);
                    return;
                }
                t.oncomplete = function() {
                    resolve(req ? req.result : undefined);
                };
                t.onerror = function() {
                    reject(t.error || new Error('数据库操作失败'));
                };
                t.onabort = function() {
                    reject(t.error || new Error('数据库事务中止'));
                };
                if (req) {
                    req.onerror = function() {
                        reject(req.error || new Error('数据库请求失败'));
                    };
                }
            });
        });
    }

    function getAllRaw(storeName) {
        return run(storeName, 'readonly', function(s) {
            return s.getAll();
        }).then(function(list) {
            return list || [];
        });
    }

    function getRaw(storeName, key) {
        return run(storeName, 'readonly', function(s) {
            return s.get(key);
        });
    }

    function putRaw(storeName, value, key) {
        return run(storeName, 'readwrite', function(s) {
            return key === undefined ? s.put(value) : s.put(value, key);
        });
    }

    function deleteRaw(storeName, key) {
        return run(storeName, 'readwrite', function(s) {
            return s['delete'](key);
        });
    }

    function clearRaw(storeName) {
        return run(storeName, 'readwrite', function(s) {
            return s.clear();
        });
    }

    function ensureData(photo) {
        if (!photo) return Promise.resolve(photo);
        if (photo.data) return Promise.resolve(photo);
        if (photo.blob && photo.blob.size > 0) {
            return blobToDataUrl(photo.blob).then(function(url) {
                photo.data = url;
                delete photo.blob;
                return putRaw('photos', photo).then(function() { return photo; });
            }).catch(function() {
                photo.data = '';
                return photo;
            });
        }
        photo.data = '';
        return Promise.resolve(photo);
    }

    function getAllHouses() {
        return getAllRaw('houses');
    }

    function getHouse(id) {
        return getRaw('houses', id).then(function(h) { return h || null; });
    }

    function addHouse(house) {
        return putRaw('houses', house).then(function() { return house; });
    }

    function putHouse(house) {
        return putRaw('houses', house).then(function() { return house; });
    }

    function getPhotosByHouseRaw(houseId) {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var t = db.transaction('photos', 'readonly');
                var req = t.objectStore('photos').index('houseId').getAll(houseId);
                req.onsuccess = function() {
                    resolve(req.result || []);
                };
                req.onerror = function() {
                    reject(req.error || new Error('照片查询失败'));
                };
            });
        });
    }

    function deleteHouse(id) {
        return getPhotosByHouseRaw(id).then(function(photos) {
            return Promise.all(photos.map(function(p) {
                return deleteRaw('photos', p.id);
            }));
        }).then(function() {
            return deleteRaw('houses', id);
        });
    }

    function getAllPhotos() {
        return getAllRaw('photos').then(function(list) {
            return Promise.all(list.map(ensureData));
        });
    }

    function getPhotosByHouse(houseId) {
        return getPhotosByHouseRaw(houseId).then(function(list) {
            return Promise.all(list.map(ensureData));
        });
    }

    function getFirstPhotoByHouse(houseId) {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var t = db.transaction('photos', 'readonly');
                var req = t.objectStore('photos').index('houseId').openCursor(IDBKeyRange.only(houseId));
                req.onsuccess = function() {
                    var cur = req.result;
                    if (cur) {
                        resolve(cur.value);
                    } else {
                        resolve(null);
                    }
                };
                req.onerror = function() {
                    reject(req.error || new Error('照片查询失败'));
                };
            });
        }).then(ensureData);
    }

    function addPhoto(photo) {
        return putRaw('photos', photo).then(function() { return photo; });
    }

    function deletePhoto(id) {
        return deleteRaw('photos', id);
    }

    function getSetting(key) {
        return getRaw('settings', key).then(function(v) {
            return v === undefined ? null : v;
        });
    }

    function setSetting(key, value) {
        return putRaw('settings', value, key);
    }

    function getAllSettings() {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var result = {};
                var t = db.transaction('settings', 'readonly');
                var req = t.objectStore('settings').openCursor();
                req.onsuccess = function() {
                    var cur = req.result;
                    if (cur) {
                        result[cur.key] = cur.value;
                        cur['continue']();
                    } else {
                        resolve(result);
                    }
                };
                req.onerror = function() {
                    reject(req.error || new Error('设置读取失败'));
                };
            });
        });
    }

    function getAllNotes() {
        return getAllRaw('notes');
    }

    function getNote(id) {
        return getRaw('notes', id).then(function(n) { return n || null; });
    }

    function putNote(note) {
        return putRaw('notes', note).then(function() { return note; });
    }

    function deleteNote(id) {
        return deleteRaw('notes', id);
    }

    function blobToDataUrl(blob) {
        return new Promise(function(resolve, reject) {
            var reader = new FileReader();
            reader.onload = function() { resolve(reader.result); };
            reader.onerror = function() { reject(reader.error || new Error('照片读取失败')); };
            reader.readAsDataURL(blob);
        });
    }

    function exportAll() {
        return Promise.all([
            getAllHouses(),
            getAllRaw('photos'),
            getAllNotes(),
            getAllSettings()
        ]).then(function(res) {
            var photos = res[1] || [];
            return Promise.all(photos.map(function(p) {
                if (p.data) {
                    return Promise.resolve({
                        id: p.id,
                        houseId: p.houseId,
                        data: p.data,
                        width: p.width,
                        height: p.height,
                        createdAt: p.createdAt
                    });
                }
                if (!p.blob) {
                    return Promise.resolve({
                        id: p.id,
                        houseId: p.houseId,
                        data: '',
                        width: p.width,
                        height: p.height,
                        createdAt: p.createdAt
                    });
                }
                return blobToDataUrl(p.blob).then(function(url) {
                    return {
                        id: p.id,
                        houseId: p.houseId,
                        data: url,
                        width: p.width,
                        height: p.height,
                        createdAt: p.createdAt
                    };
                });
            })).then(function(list) {
                return {
                    houses: res[0],
                    photos: list,
                    notes: res[2],
                    settings: res[3],
                    exportedAt: Date.now()
                };
            });
        });
    }

    function normalizePhoto(p) {
        if (p.data) {
            return Promise.resolve({
                id: p.id,
                houseId: p.houseId,
                data: p.data,
                width: p.width,
                height: p.height,
                createdAt: p.createdAt
            });
        }
        if (p.blob) {
            return blobToDataUrl(p.blob).then(function(url) {
                return {
                    id: p.id,
                    houseId: p.houseId,
                    data: url,
                    width: p.width,
                    height: p.height,
                    createdAt: p.createdAt
                };
            });
        }
        return Promise.reject(new Error('照片数据缺失: ' + (p.id || '未知')));
    }

    function clearAll() {
        return Promise.all(STORES.map(clearRaw));
    }

    var LEGACY_KEYS = ['sh_houses', 'sh_photos', 'sh_settings', 'sh_notes'];

    function getLegacyInfo() {
        var keys = [];
        var total = 0;
        try {
            LEGACY_KEYS.forEach(function(k) {
                var raw = localStorage.getItem(k);
                if (raw !== null) {
                    keys.push(k);
                    total += raw.length;
                }
            });
        } catch(e) {}
        return { keys: keys, bytes: total };
    }

    function clearLegacy() {
        var removed = [];
        try {
            LEGACY_KEYS.forEach(function(k) {
                if (localStorage.getItem(k) !== null) {
                    localStorage.removeItem(k);
                    removed.push(k);
                }
            });
        } catch(e) {}
        return Promise.resolve(removed);
    }

    function importAll(data) {
        var photos = data.photos || [];
        return Promise.all(photos.map(normalizePhoto)).then(function(normalized) {
            return clearAll().then(function() {
                var jobs = [];
                (data.houses || []).forEach(function(h) { jobs.push(putRaw('houses', h)); });
                (data.notes || []).forEach(function(n) { jobs.push(putRaw('notes', n)); });
                var settings = data.settings || {};
                Object.keys(settings).forEach(function(k) {
                    jobs.push(putRaw('settings', settings[k], k));
                });
                normalized.forEach(function(np) {
                    jobs.push(putRaw('photos', np));
                });
                return Promise.all(jobs);
            });
        });
    }

    return {
        open: open,
        addHouse: addHouse,
        putHouse: putHouse,
        getHouse: getHouse,
        getAllHouses: getAllHouses,
        deleteHouse: deleteHouse,
        addPhoto: addPhoto,
        getPhotosByHouse: getPhotosByHouse,
        getFirstPhotoByHouse: getFirstPhotoByHouse,
        deletePhoto: deletePhoto,
        getAllPhotos: getAllPhotos,
        getSetting: getSetting,
        setSetting: setSetting,
        getAllNotes: getAllNotes,
        getNote: getNote,
        putNote: putNote,
        deleteNote: deleteNote,
        exportAll: exportAll,
        importAll: importAll,
        clearAll: clearAll,
        getLegacyInfo: getLegacyInfo,
        clearLegacy: clearLegacy
    };
})();