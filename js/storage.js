window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    var KEY_SETTINGS = 'sh_settings';

    var DEFAULT_DIMS = ['采光', '噪音', '通勤', '装修'];

    var DEFAULT_SETTINGS = {
        theme: 'light',
        ratingDims: DEFAULT_DIMS.slice(),
        currentPos: null
    };

    function _read() {
        try {
            var d = localStorage.getItem(KEY_SETTINGS);
            if (!d) return Object.assign({}, DEFAULT_SETTINGS);
            var parsed = JSON.parse(d);
            return Object.assign({}, DEFAULT_SETTINGS, parsed);
        } catch (e) {
            return Object.assign({}, DEFAULT_SETTINGS);
        }
    }

    function _write(obj) {
        try {
            localStorage.setItem(KEY_SETTINGS, JSON.stringify(obj));
            return true;
        } catch (e) {
            return false;
        }
    }

    ns.storage = {
        getSettings: function() { return _read(); },

        saveSettings: function(obj) {
            var cur = _read();
            _write(Object.assign({}, cur, obj));
        },

        getTheme: function() { return _read().theme; },
        setTheme: function(t) { var s = _read(); s.theme = t; _write(s); },

        getRatingDims: function() { return _read().ratingDims.slice(); },
        setRatingDims: function(dims) {
            var s = _read();
            s.ratingDims = dims.slice();
            _write(s);
        },
        addRatingDim: function(name) {
            if (!name || !name.trim()) return false;
            var dims = ns.storage.getRatingDims();
            if (dims.indexOf(name) !== -1) return false;
            dims.push(name.trim());
            ns.storage.setRatingDims(dims);
            return true;
        },
        removeRatingDim: function(name) {
            var dims = ns.storage.getRatingDims();
            var idx = dims.indexOf(name);
            if (idx === -1) return false;
            if (idx < DEFAULT_DIMS.length) return false;
            dims.splice(idx, 1);
            ns.storage.setRatingDims(dims);
            return true;
        },

        getCurrentPosCache: function() { return _read().currentPos; },
        setCurrentPosCache: function(pos) {
            var s = _read();
            s.currentPos = pos;
            _write(s);
        }
    };
})(window.SeeHouse);