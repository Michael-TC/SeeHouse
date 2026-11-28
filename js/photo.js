var PhotoUtil = (function() {
    function compress(file, maxSize, quality) {
        maxSize = maxSize || 1600;
        quality = quality || 0.8;
        return new Promise(function(resolve, reject) {
            var reader = new FileReader();
            reader.onload = function(e) {
                var img = new Image();
                img.onload = function() {
                    var w = img.width, h = img.height;
                    if (w <= maxSize && h <= maxSize) {
                        resolve({ dataUrl: e.target.result, width: w, height: h });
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
                    resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality), width: nw, height: nh });
                };
                img.onerror = function() { reject(new Error('图片加载失败')); };
                img.src = e.target.result;
            };
            reader.onerror = function() { reject(new Error('文件读取失败')); };
            reader.readAsDataURL(file);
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
                    data: r.dataUrl,
                    width: r.width,
                    height: r.height,
                    createdAt: Date.now()
                };
            });
        }
    };
})();