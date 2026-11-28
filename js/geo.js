window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    ns.geo = {
        getCurrentPosition: function() {
            return new Promise(function(resolve, reject) {
                if (!navigator.geolocation) {
                    reject(new Error('不支持定位'));
                    return;
                }
                navigator.geolocation.getCurrentPosition(
                    function(pos) {
                        resolve({
                            lat: pos.coords.latitude,
                            lng: pos.coords.longitude,
                            accuracy: pos.coords.accuracy,
                            timestamp: pos.timestamp
                        });
                    },
                    function(err) { reject(err); },
                    { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
                );
            });
        },

        haversine: function(lat1, lng1, lat2, lng2) {
            if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
            var R = 6371000;
            var toRad = function(v) { return v * Math.PI / 180; };
            var dLat = toRad(lat2 - lat1);
            var dLng = toRad(lng2 - lng1);
            var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
                    Math.sin(dLng / 2) * Math.sin(dLng / 2);
            var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            return R * c;
        },

        formatDistance: function(meters) {
            if (meters == null) return '-';
            if (meters >= 1000) {
                return (meters / 1000).toFixed(1) + 'km';
            }
            return Math.round(meters) + 'm';
        },

        mapsUrl: function(lat, lng, label) {
            var name = encodeURIComponent(label || '房源位置');
            var ua = navigator.userAgent.toLowerCase();
            if (/iphone|ipad|ipod/.test(ua)) {
                return 'https://maps.apple.com/?q=' + lat + ',' + lng + '&name=' + name + '&ll=' + lat + ',' + lng;
            }
            return 'https://uri.amap.com/marker?position=' + lng + ',' + lat + '&name=' + name;
        },

        formatCoord: function(lat, lng) {
            if (lat == null || lng == null) return '-';
            return lat.toFixed(6) + ', ' + lng.toFixed(6);
        }
    };
})(window.SeeHouse);