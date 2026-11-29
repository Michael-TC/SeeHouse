var DB = (function() {
    var DB_NAME = 'seehouse';
    var DB_VERSION = 3;
    var STORES = ['houses', 'photos', 'videos', 'notes', 'settings'];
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
                var videoStore;
                if (!db.objectStoreNames.contains('videos')) {
                    videoStore = db.createObjectStore('videos', { keyPath: 'id' });
                } else {
                    videoStore = req.transaction.objectStore('videos');
                }
                if (!videoStore.indexNames.contains('houseId')) {
                    videoStore.createIndex('houseId', 'houseId', { unique: false });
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

    function getVideosByHouseRaw(houseId) {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var t = db.transaction('videos', 'readonly');
                var req = t.objectStore('videos').index('houseId').getAll(houseId);
                req.onsuccess = function() {
                    resolve(req.result || []);
                };
                req.onerror = function() {
                    reject(req.error || new Error('视频查询失败'));
                };
            });
        });
    }

    function deleteHouse(id) {
        return Promise.all([
            getPhotosByHouseRaw(id),
            getVideosByHouseRaw(id)
        ]).then(function(res) {
            var jobs = [];
            res[0].forEach(function(p) { jobs.push(deleteRaw('photos', p.id)); });
            res[1].forEach(function(v) { jobs.push(deleteRaw('videos', v.id)); });
            return Promise.all(jobs);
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

    function getFirstPhotoMap() {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var map = {};
                var t = db.transaction('photos', 'readonly');
                var req = t.objectStore('photos').openCursor();
                req.onsuccess = function() {
                    var cur = req.result;
                    if (!cur) {
                        resolve(map);
                        return;
                    }
                    var p = cur.value || {};
                    if (p.houseId && !map[p.houseId]) map[p.houseId] = p;
                    cur['continue']();
                };
                req.onerror = function() {
                    reject(req.error || new Error('照片查询失败'));
                };
            });
        }).then(function(map) {
            var keys = Object.keys(map);
            return Promise.all(keys.map(function(k) {
                return ensureData(map[k]).then(function(p) { return p; });
            })).then(function(list) {
                var out = {};
                keys.forEach(function(k, idx) { out[k] = list[idx]; });
                return out;
            });
        });
    }

    function addPhoto(photo) {
        return putRaw('photos', photo).then(function() { return photo; });
    }

    function deletePhoto(id) {
        return deleteRaw('photos', id);
    }

    function blobToArrayBuffer(blob) {
        if (blob.arrayBuffer) return blob.arrayBuffer();
        return new Promise(function(resolve, reject) {
            var reader = new FileReader();
            reader.onload = function() { resolve(reader.result); };
            reader.onerror = function() { reject(reader.error || new Error('视频读取失败')); };
            reader.readAsArrayBuffer(blob);
        });
    }

    function videoRecordToBlob(v) {
        if (v.buffer) {
            try {
                return Promise.resolve(new Blob([v.buffer], { type: v.type || 'video/mp4' }));
            } catch(e) {
                return Promise.resolve(null);
            }
        }
        if (v.blob && v.blob.size > 0) {
            return Promise.resolve(v.blob);
        }
        return Promise.resolve(null);
    }

    function toVideoRecord(v, blob) {
        return {
            id: v.id,
            houseId: v.houseId,
            name: v.name || '视频',
            size: v.size || (blob ? blob.size : 0),
            duration: v.duration || 0,
            type: v.type || 'video/mp4',
            thumb: v.thumb || '',
            createdAt: v.createdAt || Date.now(),
            blob: blob
        };
    }

    function addVideo(video) {
        var record = {
            id: video.id,
            houseId: video.houseId,
            name: video.name || '视频',
            size: video.size || 0,
            duration: video.duration || 0,
            type: video.type || 'video/mp4',
            thumb: video.thumb || '',
            createdAt: video.createdAt || Date.now()
        };
        var src = video.file || video.blob;
        var ready;
        if (src && src.arrayBuffer) {
            ready = blobToArrayBuffer(src).then(function(buf) {
                record.buffer = buf;
                record.size = buf.byteLength || record.size;
                return record;
            });
        } else if (video.buffer) {
            record.buffer = video.buffer;
            ready = Promise.resolve(record);
        } else {
            ready = Promise.resolve(record);
        }
        return ready.then(function(rec) {
            return putRaw('videos', rec).then(function() { return rec; });
        });
    }

    function getVideosByHouse(houseId) {
        return getVideosByHouseRaw(houseId).then(function(list) {
            return (list || []).map(function(v) {
                return toVideoRecord(v, null);
            });
        });
    }

    function getVideoBlob(id) {
        return getRaw('videos', id).then(function(v) {
            if (!v) return null;
            return videoRecordToBlob(v);
        });
    }

    function deleteVideo(id) {
        return deleteRaw('videos', id);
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

    function dataUrlToBlob(dataUrl) {
        return new Promise(function(resolve, reject) {
            try {
                var parts = String(dataUrl).split(',');
                var meta = parts[0] || '';
                var isBase64 = meta.indexOf('base64') !== -1;
                var body = parts.slice(1).join(',');
                var mime = (meta.match(/data:([^;]+)/) || [])[1] || 'video/mp4';
                if (isBase64) {
                    var bin = atob(body);
                    var len = bin.length;
                    var arr = new Uint8Array(len);
                    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
                    resolve(new Blob([arr], { type: mime }));
                } else {
                    resolve(new Blob([decodeURIComponent(body)], { type: mime }));
                }
            } catch(e) {
                reject(e);
            }
        });
    }

    function exportAll() {
        return Promise.all([
            getAllHouses(),
            getAllRaw('photos'),
            getAllRaw('videos'),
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
                var videos = res[2] || [];
                return Promise.all(videos.map(function(v) {
                    var base = {
                        id: v.id,
                        houseId: v.houseId,
                        name: v.name,
                        size: v.size,
                        duration: v.duration,
                        type: v.type,
                        thumb: v.thumb,
                        createdAt: v.createdAt
                    };
                    if (v.data) {
                        base.data = v.data;
                        return Promise.resolve(base);
                    }
                    return videoRecordToBlob(v).then(function(blob) {
                        if (!blob) {
                            base.data = '';
                            return base;
                        }
                        return blobToDataUrl(blob).then(function(url) {
                            base.data = url;
                            return base;
                        });
                    });
                })).then(function(videoList) {
                    return {
                        houses: res[0],
                        photos: list,
                        videos: videoList,
                        notes: res[3],
                        settings: res[4],
                        exportedAt: Date.now()
                    };
                });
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

    function textBytes(str) {
        if (!str) return 0;
        try {
            if (window.TextEncoder) return new TextEncoder().encode(str).length;
        } catch(e) {}
        return str.length;
    }

    function getVideoStats() {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var count = 0;
                var bytes = 0;
                var t = db.transaction('videos', 'readonly');
                var req = t.objectStore('videos').openCursor();
                req.onsuccess = function() {
                    var cur = req.result;
                    if (!cur) {
                        resolve({ count: count, bytes: bytes });
                        return;
                    }
                    var v = cur.value || {};
                    count++;
                    if (v.buffer && v.buffer.byteLength) bytes += v.buffer.byteLength;
                    else if (v.blob && v.blob.size) bytes += v.blob.size;
                    else if (v.size) bytes += v.size;
                    if (v.thumb) bytes += textBytes(v.thumb);
                    cur['continue']();
                };
                req.onerror = function() {
                    reject(req.error || new Error('视频统计失败'));
                };
            });
        });
    }

    function migrateVideoBlobs() {
        return getAllRaw('videos').then(function(list) {
            var jobs = [];
            (list || []).forEach(function(v) {
                if (!v || v.buffer) return;
                if (!v.blob || !v.blob.size) return;
                var rec = {
                    id: v.id,
                    houseId: v.houseId,
                    name: v.name || '视频',
                    size: v.size || 0,
                    duration: v.duration || 0,
                    type: v.type || 'video/mp4',
                    thumb: v.thumb || '',
                    createdAt: v.createdAt || Date.now()
                };
                jobs.push(blobToArrayBuffer(v.blob).then(function(buf) {
                    rec.buffer = buf;
                    rec.size = buf.byteLength || rec.size;
                    return putRaw('videos', rec);
                }).catch(function() {}));
            });
            if (jobs.length === 0) return;
            return Promise.all(jobs);
        }).catch(function() {});
    }

    function getPhotoStats() {
        return open().then(function(db) {
            return new Promise(function(resolve, reject) {
                var count = 0;
                var bytes = 0;
                var t = db.transaction('photos', 'readonly');
                var req = t.objectStore('photos').openCursor();
                req.onsuccess = function() {
                    var cur = req.result;
                    if (!cur) {
                        resolve({ count: count, bytes: bytes });
                        return;
                    }
                    var p = cur.value || {};
                    count++;
                    if (p.data) bytes += textBytes(p.data);
                    else if (p.blob && p.blob.size) bytes += p.blob.size;
                    cur['continue']();
                };
                req.onerror = function() {
                    reject(req.error || new Error('照片统计失败'));
                };
            });
        });
    }

    function getStorageUsage() {
        return Promise.all([
            getAllHouses(),
            getPhotoStats(),
            getAllNotes(),
            getAllSettings(),
            getVideoStats()
        ]).then(function(res) {
            var houses = res[0] || [];
            var photoStats = res[1] || { count: 0, bytes: 0 };
            var notes = res[2] || [];
            var settings = res[3] || {};
            var videoStats = res[4] || { count: 0, bytes: 0 };
            var houseBytes = textBytes(JSON.stringify(houses));
            var noteBytes = textBytes(JSON.stringify(notes));
            var settingBytes = textBytes(JSON.stringify(settings));
            var photoBytes = photoStats.bytes || 0;
            var videoBytes = videoStats.bytes || 0;
            var detail = {
                houses: houseBytes,
                photos: photoBytes,
                videos: videoBytes,
                notes: noteBytes,
                settings: settingBytes,
                photoCount: photoStats.count || 0,
                videoCount: videoStats.count || 0,
                houseCount: houses.length,
                noteCount: notes.length
            };
            var total = houseBytes + photoBytes + videoBytes + noteBytes + settingBytes;
            var estimate = null;
            if (navigator.storage && navigator.storage.estimate) {
                estimate = navigator.storage.estimate().catch(function() { return null; });
            } else {
                estimate = Promise.resolve(null);
            }
            return estimate.then(function(est) {
                return {
                    total: total,
                    detail: detail,
                    quota: est && est.quota ? est.quota : null,
                    usage: est && est.usage ? est.usage : null
                };
            });
        });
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

    function normalizeVideo(v) {
        var base = {
            id: v.id,
            houseId: v.houseId,
            name: v.name || '视频',
            size: v.size || 0,
            duration: v.duration || 0,
            type: v.type || 'video/mp4',
            thumb: v.thumb || '',
            createdAt: v.createdAt || Date.now()
        };
        if (v.data) {
            return dataUrlToBlob(v.data).then(function(blob) {
                return blobToArrayBuffer(blob).then(function(buf) {
                    base.buffer = buf;
                    base.size = buf.byteLength || base.size;
                    return base;
                });
            }).catch(function() {
                return base;
            });
        }
        return Promise.resolve(base);
    }

    function importAll(data) {
        var photos = data.photos || [];
        var videos = data.videos || [];
        return Promise.all([
            Promise.all(photos.map(normalizePhoto)),
            Promise.all(videos.map(normalizeVideo))
        ]).then(function(res) {
            return open().then(function(db) {
                return new Promise(function(resolve, reject) {
                    var t;
                    try {
                        t = db.transaction(STORES, 'readwrite');
                    } catch(e) {
                        reject(e);
                        return;
                    }
                    t.oncomplete = function() { resolve(); };
                    t.onerror = function() { reject(t.error || new Error('导入失败')); };
                    t.onabort = function() { reject(t.error || new Error('导入已中止')); };
                    try {
                        STORES.forEach(function(name) { t.objectStore(name).clear(); });
                        (data.houses || []).forEach(function(h) { t.objectStore('houses').put(h); });
                        (data.notes || []).forEach(function(n) { t.objectStore('notes').put(n); });
                        var settings = data.settings || {};
                        Object.keys(settings).forEach(function(k) { t.objectStore('settings').put(settings[k], k); });
                        (res[0] || []).forEach(function(np) { t.objectStore('photos').put(np); });
                        (res[1] || []).forEach(function(nv) { t.objectStore('videos').put(nv); });
                    } catch(e) {
                        try { t.abort(); } catch(e2) {}
                        reject(e);
                    }
                });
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
        getFirstPhotoMap: getFirstPhotoMap,
        deletePhoto: deletePhoto,
        getAllPhotos: getAllPhotos,
        addVideo: addVideo,
        getVideosByHouse: getVideosByHouse,
        getVideoBlob: getVideoBlob,
        deleteVideo: deleteVideo,
        getSetting: getSetting,
        setSetting: setSetting,
        getAllNotes: getAllNotes,
        getNote: getNote,
        putNote: putNote,
        deleteNote: deleteNote,
        exportAll: exportAll,
        importAll: importAll,
        getStorageUsage: getStorageUsage,
        migrateVideoBlobs: migrateVideoBlobs,
        clearAll: clearAll,
        getLegacyInfo: getLegacyInfo,
        clearLegacy: clearLegacy
    };
})();
