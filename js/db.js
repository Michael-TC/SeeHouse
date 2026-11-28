var DB = (function() {
    var HOUSES_KEY = 'sh_houses';
    var PHOTOS_KEY = 'sh_photos';
    var SETTINGS_KEY = 'sh_settings';
    var NOTES_KEY = 'sh_notes';

    function read(key) {
        try {
            var raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch(e) { return null; }
    }
    function write(key, val) {
        try { localStorage.setItem(key, JSON.stringify(val)); } catch(e) {}
    }

    function open() {
        return Promise.resolve();
    }

    function getAllHouses() {
        var list = read(HOUSES_KEY) || [];
        return Promise.resolve(list);
    }

    function getHouse(id) {
        var list = read(HOUSES_KEY) || [];
        var h = null;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) { h = list[i]; break; }
        }
        return Promise.resolve(h);
    }

    function addHouse(house) {
        var list = read(HOUSES_KEY) || [];
        list.push(house);
        write(HOUSES_KEY, list);
        return Promise.resolve(house);
    }

    function putHouse(house) {
        var list = read(HOUSES_KEY) || [];
        var found = false;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === house.id) { list[i] = house; found = true; break; }
        }
        if (!found) list.push(house);
        write(HOUSES_KEY, list);
        return Promise.resolve(house);
    }

    function deleteHouse(id) {
        var list = read(HOUSES_KEY) || [];
        list = list.filter(function(h) { return h.id !== id; });
        write(HOUSES_KEY, list);
        var photos = read(PHOTOS_KEY) || [];
        photos = photos.filter(function(p) { return p.houseId !== id; });
        write(PHOTOS_KEY, photos);
        return Promise.resolve();
    }

    function getAllPhotos() {
        return Promise.resolve(read(PHOTOS_KEY) || []);
    }

    function getPhotosByHouse(houseId) {
        var photos = read(PHOTOS_KEY) || [];
        return Promise.resolve(photos.filter(function(p) { return p.houseId === houseId; }));
    }

    function addPhoto(photo) {
        var list = read(PHOTOS_KEY) || [];
        list.push(photo);
        write(PHOTOS_KEY, list);
        return Promise.resolve(photo);
    }

    function deletePhoto(id) {
        var photos = read(PHOTOS_KEY) || [];
        photos = photos.filter(function(p) { return p.id !== id; });
        write(PHOTOS_KEY, photos);
        return Promise.resolve();
    }

    function getSetting(key) {
        var s = read(SETTINGS_KEY) || {};
        return Promise.resolve(s[key] !== undefined ? s[key] : null);
    }

    function setSetting(key, value) {
        var s = read(SETTINGS_KEY) || {};
        s[key] = value;
        write(SETTINGS_KEY, s);
        return Promise.resolve();
    }

    function getAllNotes() {
        return Promise.resolve(read(NOTES_KEY) || []);
    }

    function getNote(id) {
        var list = read(NOTES_KEY) || [];
        var n = null;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) { n = list[i]; break; }
        }
        return Promise.resolve(n);
    }

    function putNote(note) {
        var list = read(NOTES_KEY) || [];
        var found = false;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === note.id) { list[i] = note; found = true; break; }
        }
        if (!found) list.push(note);
        write(NOTES_KEY, list);
        return Promise.resolve(note);
    }

    function deleteNote(id) {
        var list = read(NOTES_KEY) || [];
        list = list.filter(function(n) { return n.id !== id; });
        write(NOTES_KEY, list);
        return Promise.resolve();
    }

    function exportAll() {
        return Promise.resolve({
            houses: read(HOUSES_KEY) || [],
            photos: read(PHOTOS_KEY) || [],
            settings: read(SETTINGS_KEY) || {},
            notes: read(NOTES_KEY) || [],
            exportedAt: Date.now()
        });
    }

    function importAll(data) {
        write(HOUSES_KEY, data.houses || []);
        write(PHOTOS_KEY, data.photos || []);
        write(SETTINGS_KEY, data.settings || {});
        write(NOTES_KEY, data.notes || []);
        return Promise.resolve();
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
        deletePhoto: deletePhoto,
        getAllPhotos: getAllPhotos,
        getSetting: getSetting,
        setSetting: setSetting,
        getAllNotes: getAllNotes,
        getNote: getNote,
        putNote: putNote,
        deleteNote: deleteNote,
        exportAll: exportAll,
        importAll: importAll
    };
})();