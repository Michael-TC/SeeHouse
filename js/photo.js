var PhotoUtil = (function() {
    function compress(file, maxSize, quality) {
        maxSize = maxSize || 1600;
        quality = quality || 0.8;
        return new Promise(function(resolve, reject) {
            var url = URL.createObjectURL(file);
            var img = new Image();
            img.onload = function() {
                var w = img.width, h = img.height;
                if (w <= maxSize && h <= maxSize) {
                    URL.revokeObjectURL(url);
                    resolve({ blob: file, width: w, height: h });
                    return;
                }
                var ratio = Math.min(maxSize / w, maxSize / h);
                var nw = Math.round(w * ratio);
                var nh = Math.round(h * ratio);
                var canvas = document.createElement('canvas');
                canvas.width = nw;
                canvas.height = nh;
                var ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, nw, nh);
                canvas.toBlob(function(blob) {
                    URL.revokeObjectURL(url);
                    if (!blob) {
                        reject(new Error('图片压缩失败'));
                        return;
                    }
                    resolve({ blob: blob, width: nw, height: nh });
                }, 'image/jpeg', quality);
            };
            img.onerror = function() {
                URL.revokeObjectURL(url);
                reject(new Error('图片加载失败'));
            };
            img.src = url;
        });
    }

    function uid() {
        return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6);
    }

    return {
        process: function(file) {
            return compress(file).then(function(r) {
                return {
                    id: uid(),
                    blob: r.blob,
                    width: r.width,
                    height: r.height,
                    createdAt: Date.now()
                };
            });
        }
    };
})();