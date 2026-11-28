var GeoUtil = (function() {
    function get() {
        return new Promise(function(resolve, reject) {
            if (!navigator.geolocation) {
                reject(new Error('不支持定位'));
                return;
            }
            navigator.geolocation.getCurrentPosition(
                function(pos) {
                    resolve({
                        latitude: pos.coords.latitude,
                        longitude: pos.coords.longitude,
                        accuracy: pos.coords.accuracy,
                        timestamp: pos.timestamp
                    });
                },
                function(err) {
                    var msg = '定位失败';
                    if (err.code === 1) msg = '请允许定位权限';
                    else if (err.code === 2) msg = '位置不可用';
                    else if (err.code === 3) msg = '定位超时';
                    reject(new Error(msg));
                },
                { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
            );
        });
    }

    function format(geo) {
        if (!geo) return '未获取';
        return geo.latitude.toFixed(6) + ', ' + geo.longitude.toFixed(6);
    }

    function formatTime(ts) {
        if (!ts) return '';
        var d = new Date(ts);
        var pad = function(n) { return n < 10 ? '0' + n : n; };
        return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    return { get: get, format: format, formatTime: formatTime };
})();