window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    ns.photo = {
        compressImage: function(file, maxSize, quality) {
            maxSize = maxSize || 1600;
            quality = quality || 0.8;
            return new Promise(function(resolve, reject) {
                var reader = new FileReader();
                reader.onerror = function() { reject(reader.error); };
                reader.onload = function() {
                    var img = new Image();
                    img.onerror = function() { reject(new Error('图片加载失败')); };
                    img.onload = function() {
                        var w = img.width, h = img.height;
                        var scale = Math.min(1, maxSize / Math.max(w, h));
                        var cw = Math.round(w * scale);
                        var ch = Math.round(h * scale);
                        var canvas = document.createElement('canvas');
                        canvas.width = cw;
                        canvas.height = ch;
                        var ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, cw, ch);
                        canvas.toBlob(
                            function(blob) {
                                if (!blob) { reject(new Error('压缩失败')); return; }
                                blob._width = cw;
                                blob._height = ch;
                                resolve(blob);
                            },
                            'image/jpeg',
                            quality
                        );
                    };
                    img.src = reader.result;
                };
                reader.readAsDataURL(file);
            });
        },

        blobToDataURL: function(blob) {
            return new Promise(function(resolve, reject) {
                if (!blob) { resolve(''); return; }
                var r = new FileReader();
                r.onload = function() { resolve(r.result); };
                r.onerror = function() { reject(r.error); };
                r.readAsDataURL(blob);
            });
        },

        dataURLToBlob: function(dataURL) {
            var arr = dataURL.split(',');
            var mime = arr[0].match(/:(.*?);/)[1];
            var bstr = atob(arr[1]);
            var n = bstr.length;
            var u8 = new Uint8Array(n);
            while (n--) { u8[n] = bstr.charCodeAt(n); }
            return new Blob([u8], { type: mime });
        },

        fileSizeStr: function(bytes) {
            if (bytes == null) return '-';
            if (bytes < 1024) return bytes + 'B';
            if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + 'KB';
            return (bytes / 1024 / 1024).toFixed(1) + 'MB';
        }
    };
})(window.SeeHouse);