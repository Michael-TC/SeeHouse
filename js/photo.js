var PhotoUtil = (function() {
    function readAsDataUrl(file) {
        return new Promise(function(resolve, reject) {
            var reader = new FileReader();
            reader.onload = function() { resolve(reader.result); };
            reader.onerror = function() { reject(reader.error || new Error('图片读取失败')); };
            reader.readAsDataURL(file);
        });
    }

    function compress(file, maxSize, quality) {
        maxSize = maxSize || 1600;
        quality = quality || 0.8;
        return readAsDataUrl(file).then(function(dataUrl) {
            return new Promise(function(resolve, reject) {
                var img = new Image();
                img.onload = function() {
                    var w = img.width, h = img.height;
                    if (w <= maxSize && h <= maxSize) {
                        resolve({ data: dataUrl, width: w, height: h });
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
                    var out;
                    try {
                        out = canvas.toDataURL('image/jpeg', quality);
                    } catch (e) {
                        reject(new Error('图片压缩失败'));
                        return;
                    }
                    if (!out || out === 'data:,') {
                        reject(new Error('图片压缩失败'));
                        return;
                    }
                    resolve({ data: out, width: nw, height: nh });
                };
                img.onerror = function() {
                    reject(new Error('图片加载失败'));
                };
                img.src = dataUrl;
            });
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
                    data: r.data,
                    width: r.width,
                    height: r.height,
                    createdAt: Date.now()
                };
            });
        }
    };
})();