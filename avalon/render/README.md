# 盾牌、圓桌、卡牌的 3D 算圖

```
pip install bpy pillow scipy cairosvg
python shields.py        # 11 面玩家盾牌
python parts.py          # 圓桌、皇冠、籌碼、卡牌、角色盾牌（可以只算幾個：python parts.py table crown）
python pack.py           # 縮成手機用的 webp，放進 avalon/a/
```

材質和燈光在 `kit.py`。改了圖要讓手機抓新版，把 `app.js`、`page.html` 裡的 `?v=1` 加一。
