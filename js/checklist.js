window.SeeHouse = window.SeeHouse || {};

(function(ns) {
    var DEFAULT_TEMPLATE_ITEMS = [
        '进门感受（气味、光线、温度）',
        '客厅采光',
        '客厅视野',
        '厨房排烟是否通畅',
        '卫生间是否漏水/有异味',
        '卧室隔音（关窗/开窗）',
        '家具家电是否可用',
        '门窗密封情况',
        '楼道卫生与安保',
        '周边噪音（马路/商业/施工）',
        '停车位是否充足',
        '电梯运行状态',
        '水电燃气表读数',
        '房东/中介沟通'
    ];

    function genItemId() {
        return 'it_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function cleanLine(line) {
        line = line.trim();
        if (!line) return '';
        line = line.replace(/^[\s\u3000]*[\d]+[\.、\)）\s]+/, '');
        line = line.replace(/^[\s\u3000]*[一二三四五六七八九十][、\.）\s]+/, '');
        line = line.replace(/^[\s\u3000]*[①②③④⑤⑥⑦⑧⑨⑩][\s]*/, '');
        line = line.replace(/^[\s\u3000]*[\-\*•●○□☐▫■◇◆\-·][\s]*/, '');
        line = line.replace(/^[\s\u3000]*[√✔☑×✗✘][\s]*/, '');
        line = line.trim();
        if (!line) return '';
        if (!/[\u4e00-\u9fa5A-Za-z0-9]/.test(line)) return '';
        return line;
    }

    function splitTextToItems(text) {
        if (!text) return [];
        var raw = text.split(/\r?\n+/);
        var items = [];
        raw.forEach(function(line) {
            var c = cleanLine(line);
            if (c && c.length >= 1) {
                items.push({ id: genItemId(), text: c, state: 'none' });
            }
        });
        return items;
    }

    function calcProgress(items) {
        if (!items || items.length === 0) return { done: 0, total: 0 };
        var done = 0;
        items.forEach(function(it) { if (it.state !== 'none') done++; });
        return { done: done, total: items.length };
    }

    ns.checklist = {
        genItemId: genItemId,
        splitTextToItems: splitTextToItems,
        calcProgress: calcProgress,

        ensureTemplate: function() {
            return ns.db.getTemplateList().then(function(tpl) {
                if (tpl) return tpl;
                var items = DEFAULT_TEMPLATE_ITEMS.map(function(t) {
                    return { id: genItemId(), text: t, state: 'none' };
                });
                return ns.db.addList({
                    houseId: null,
                    name: '默认看房清单',
                    items: items
                });
            });
        },

        copyTemplateToHouse: function(houseId) {
            return ns.db.getTemplateList().then(function(tpl) {
                if (!tpl) return null;
                var items = (tpl.items || []).map(function(it) {
                    return { id: genItemId(), text: it.text, state: 'none' };
                });
                return ns.db.addList({
                    houseId: houseId,
                    name: tpl.name || '看房清单',
                    items: items
                });
            });
        },

        createEmptyList: function(houseId, name) {
            return ns.db.addList({
                houseId: houseId,
                name: name || '新清单',
                items: []
            });
        },

        createListFromText: function(houseId, name, text) {
            var items = splitTextToItems(text);
            return ns.db.addList({
                houseId: houseId,
                name: name || '粘贴清单',
                items: items
            });
        }
    };
})(window.SeeHouse);