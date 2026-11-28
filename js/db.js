window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    var DB_NAME = 'seehouse';
    var DB_VERSION = 1;
    var STORE_HOUSES = 'houses';
    var STORE_CHECKINS = 'checkins';
    var STORE_PHOTOS = 'photos';
    var STORE_LISTS = 'lists';

    var _db = null;

    function openDB() {
        if (_db) return Promise.resolve(_db);
        return new Promise(function(resolve, reject) {
            var req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function(e) {
                var db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_HOUSES)) {
                    var s = db.createObjectStore(STORE_HOUSES, { keyPath: 'id', autoIncrement: true });
                    s.createIndex('idx_created', 'createdAt');
                    s.createIndex('idx_status', 'status');
                }
                if (!db.objectStoreNames.contains(STORE_CHECKINS)) {
                    var c = db.createObjectStore(STORE_CHECKINS, { keyPath: 'id', autoIncrement: true });
                    c.createIndex('idx_house', 'houseId');
                }
                if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
                    var p = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id', autoIncrement: true });
                    p.createIndex('idx_house', 'houseId');
                }
                if (!db.objectStoreNames.contains(STORE_LISTS)) {
                    var l = db.createObjectStore(STORE_LISTS, { keyPath: 'id', autoIncrement: true });
                    l.createIndex('idx_house', 'houseId');
                }
            };
            req.onsuccess = function(e) {
                _db = e.target.result;
                resolve(_db);
            };
            req.onerror = function(e) {
                reject(e.target.error);
            };
        });
    }

    function tx(storeName, mode) {
        return openDB().then(function(db) {
            return new Promise(function(resolve, reject) {
                var t = db.transaction(storeName, mode || 'readonly');
                var s = t.objectStore(storeName);
                t.onerror = function() { reject(t.error); };
                t.onabort = function() { reject(t.error); };
                resolve(s);
            });
        });
    }

    function requestPromise(req) {
        return new Promise(function(resolve, reject) {
            req.onsuccess = function() { resolve(req.result); };
            req.onerror = function() { reject(req.error); };
        });
    }

    function genId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }

    ns.db = {
        open: openDB,

        /* ========== Houses ========== */
        addHouse: function(data) {
            data.id = data.id || genId();
            data.createdAt = data.createdAt || Date.now();
            data.updatedAt = Date.now();
            return tx(STORE_HOUSES, 'readwrite').then(function(s) { return requestPromise(s.add(data)); });
        },
        putHouse: function(data) {
            data.updatedAt = Date.now();
            return tx(STORE_HOUSES, 'readwrite').then(function(s) { return requestPromise(s.put(data)); });
        },
        getHouse: function(id) {
            return tx(STORE_HOUSES).then(function(s) { return requestPromise(s.get(id)); });
        },
        getAllHouses: function() {
            return tx(STORE_HOUSES).then(function(s) { return requestPromise(s.getAll()); }).then(function(arr) {
                arr.sort(function(a, b) { return b.updatedAt - a.updatedAt; });
                return arr;
            });
        },
        deleteHouse: function(id) {
            return tx(STORE_HOUSES, 'readwrite').then(function(s) { return requestPromise(s.delete(id)); });
        },

        /* ========== Checkins ========== */
        addCheckin: function(data) {
            data.id = genId();
            data.createdAt = data.createdAt || Date.now();
            return tx(STORE_CHECKINS, 'readwrite').then(function(s) { return requestPromise(s.add(data)); });
        },
        getCheckinsByHouse: function(houseId) {
            return tx(STORE_CHECKINS).then(function(s) {
                var idx = s.index('idx_house');
                return requestPromise(idx.getAll(houseId));
            }).then(function(arr) {
                arr.sort(function(a, b) { return b.createdAt - a.createdAt; });
                return arr;
            });
        },
        deleteCheckinsByHouse: function(houseId) {
            return tx(STORE_CHECKINS, 'readwrite').then(function(s) {
                return new Promise(function(resolve, reject) {
                    var idx = s.index('idx_house');
                    var req = idx.getAllKeys(houseId);
                    req.onsuccess = function() {
                        var keys = req.result;
                        keys.forEach(function(k) { s.delete(k); });
                        resolve();
                    };
                    req.onerror = function() { reject(req.error); };
                });
            });
        },

        /* ========== Photos ========== */
        addPhoto: function(data) {
            data.id = genId();
            data.createdAt = data.createdAt || Date.now();
            return tx(STORE_PHOTOS, 'readwrite').then(function(s) { return requestPromise(s.add(data)); });
        },
        getPhoto: function(id) {
            return tx(STORE_PHOTOS).then(function(s) { return requestPromise(s.get(id)); });
        },
        getPhotosByHouse: function(houseId) {
            return tx(STORE_PHOTOS).then(function(s) {
                var idx = s.index('idx_house');
                return requestPromise(idx.getAll(houseId));
            }).then(function(arr) {
                arr.sort(function(a, b) { return a.createdAt - b.createdAt; });
                return arr;
            });
        },
        deletePhoto: function(id) {
            return tx(STORE_PHOTOS, 'readwrite').then(function(s) { return requestPromise(s.delete(id)); });
        },
        deletePhotosByHouse: function(houseId) {
            return tx(STORE_PHOTOS, 'readwrite').then(function(s) {
                return new Promise(function(resolve, reject) {
                    var idx = s.index('idx_house');
                    var req = idx.getAllKeys(houseId);
                    req.onsuccess = function() {
                        var keys = req.result;
                        keys.forEach(function(k) { s.delete(k); });
                        resolve();
                    };
                    req.onerror = function() { reject(req.error); };
                });
            });
        },

        /* ========== Lists ========== */
        addList: function(data) {
            data.id = data.id || genId();
            data.createdAt = data.createdAt || Date.now();
            data.updatedAt = Date.now();
            return tx(STORE_LISTS, 'readwrite').then(function(s) { return requestPromise(s.add(data)); });
        },
        putList: function(data) {
            data.updatedAt = Date.now();
            return tx(STORE_LISTS, 'readwrite').then(function(s) { return requestPromise(s.put(data)); });
        },
        getList: function(id) {
            return tx(STORE_LISTS).then(function(s) { return requestPromise(s.get(id)); });
        },
        getTemplateList: function() {
            return tx(STORE_LISTS).then(function(s) {
                return new Promise(function(resolve, reject) {
                    var idx = s.index('idx_house');
                    var req = idx.getAll(null);
                    req.onsuccess = function() {
                        resolve(req.result && req.result.length ? req.result[0] : null);
                    };
                    req.onerror = function() { reject(req.error); };
                });
            });
        },
        getListsByHouse: function(houseId) {
            return tx(STORE_LISTS).then(function(s) {
                var idx = s.index('idx_house');
                return requestPromise(idx.getAll(houseId));
            }).then(function(arr) {
                arr.sort(function(a, b) { return a.createdAt - b.createdAt; });
                return arr;
            });
        },
        deleteList: function(id) {
            return tx(STORE_LISTS, 'readwrite').then(function(s) { return requestPromise(s.delete(id)); });
        },
        deleteListsByHouse: function(houseId) {
            return tx(STORE_LISTS, 'readwrite').then(function(s) {
                return new Promise(function(resolve, reject) {
                    var idx = s.index('idx_house');
                    var req = idx.getAllKeys(houseId);
                    req.onsuccess = function() {
                        var keys = req.result;
                        keys.forEach(function(k) { s.delete(k); });
                        resolve();
                    };
                    req.onerror = function() { reject(req.error); };
                });
            });
        },

        /* ========== 全清空 ========== */
        clearAll: function() {
            return openDB().then(function(db) {
                var stores = [STORE_HOUSES, STORE_CHECKINS, STORE_PHOTOS, STORE_LISTS];
                var chain = Promise.resolve();
                stores.forEach(function(name) {
                    chain = chain.then(function() {
                        return new Promise(function(resolve, reject) {
                            var t = db.transaction(name, 'readwrite');
                            t.objectStore(name).clear();
                            t.oncomplete = resolve;
                            t.onerror = function() { reject(t.error); };
                        });
                    });
                });
                return chain;
            });
        },

        /* ========== 导出全部数据（照片除外，需要单独处理 blob） ========== */
        exportAll: function() {
            var result = {
                houses: [],
                checkins: [],
                photos: [],
                lists: [],
                exportAt: Date.now(),
                version: 1
            };
            return Promise.all([
                ns.db.getAllHouses(),
                tx(STORE_CHECKINS).then(function(s) { return requestPromise(s.getAll()); }),
                tx(STORE_PHOTOS).then(function(s) { return requestPromise(s.getAll()); }),
                ns.db.getTemplateList().then(function(t) { return t ? [t] : []; }),
                tx(STORE_LISTS).then(function(s) { return requestPromise(s.getAll()); })
            ]).then(function(res) {
                result.houses = res[0];
                result.checkins = res[1];
                result.photos = res[2];
                result.lists = res[3].concat(res[4].filter(function(l) { return l.houseId !== null; }));
                // 把 blob 转成 dataURL
                return Promise.all(result.photos.map(function(p) {
                    return new Promise(function(resolve) {
                        var reader = new FileReader();
                        reader.onload = function() {
                            p._blobDataURL = reader.result;
                            resolve();
                        };
                        reader.onerror = function() { resolve(); };
                        reader.readAsDataURL(p.blob);
                    });
                })).then(function() {
                    result.photos = result.photos.map(function(p) {
                        return {
                            id: p.id,
                            houseId: p.houseId,
                            blobDataURL: p._blobDataURL,
                            width: p.width,
                            height: p.height,
                            createdAt: p.createdAt
                        };
                    });
                    return result;
                });
            });
        },

        importAll: function(data) {
            return ns.db.clearAll().then(function() {
                var chain = Promise.resolve();
                (data.houses || []).forEach(function(h) {
                    chain = chain.then(function() {
                        return tx(STORE_HOUSES, 'readwrite').then(function(s) { return requestPromise(s.add(h)); });
                    });
                });
                (data.checkins || []).forEach(function(c) {
                    chain = chain.then(function() {
                        return tx(STORE_CHECKINS, 'readwrite').then(function(s) { return requestPromise(s.add(c)); });
                    });
                });
                (data.lists || []).forEach(function(l) {
                    chain = chain.then(function() {
                        return tx(STORE_LISTS, 'readwrite').then(function(s) { return requestPromise(s.add(l)); });
                    });
                });
                (data.photos || []).forEach(function(p) {
                    chain = chain.then(function() {
                        return new Promise(function(resolve) {
                            if (!p.blobDataURL) return resolve();
                            var img = new Image();
                            img.onload = function() {
                                var blob = ns.photo.dataURLToBlob(p.blobDataURL);
                                return tx(STORE_PHOTOS, 'readwrite').then(function(s) {
                                    var rec = {
                                        id: p.id,
                                        houseId: p.houseId,
                                        blob: blob,
                                        width: p.width,
                                        height: p.height,
                                        createdAt: p.createdAt
                                    };
                                    return requestPromise(s.add(rec));
                                }).then(resolve);
                            };
                            img.onerror = function() { resolve(); };
                            img.src = p.blobDataURL;
                        });
                    });
                });
                return chain;
            });
        }
    };
})(window.SeeHouse);