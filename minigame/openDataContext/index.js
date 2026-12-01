/**
 * 微信小游戏开放数据域（真实好友排行榜 & 微信群排行榜绘制）
 * 严格遵循《全局视觉规范 v1.3-final》冷调科技卡片风格
 */
if (typeof wx !== 'undefined' && wx.onMessage) {
  const sharedCanvas = wx.getSharedCanvas();
  const ctx = sharedCanvas.getContext('2d');
  const avatarCache = {};
  const avatarLoading = {};
  const MAX_AVATAR_CACHE = 30;

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderList(items, title) {
    const W = sharedCanvas.width;
    const H = sharedCanvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#181D29';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(title, 20, 34);

    if (!items || items.length === 0) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无好友战绩，快去转发邀请好友 PK 吧', W / 2, H / 2);
      ctx.textAlign = 'left';
      return;
    }

    const rowH = 74;
    const startY = 52;
    items.slice(0, 8).forEach((u, idx) => {
      const y = startY + idx * (rowH + 10);
      drawRoundedRect(12, y, W - 24, rowH, 14);
      ctx.fillStyle = '#1F2636';
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? '#F59E0B' : 'rgba(148,163,184,0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 排名数字
      ctx.fillStyle = idx < 3 ? '#FFD447' : '#94A3B8';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), 40, y + 46);
      ctx.textAlign = 'left';

      // 微信好友头像
      const ax = 68;
      const ay = y + 13;
      const aSize = 48;
      if (u.avatarUrl && avatarCache[u.avatarUrl]) {
        ctx.save();
        drawRoundedRect(ax, ay, aSize, aSize, 10);
        ctx.clip();
        ctx.drawImage(avatarCache[u.avatarUrl], ax, ay, aSize, aSize);
        ctx.restore();
      } else {
        drawRoundedRect(ax, ay, aSize, aSize, 10);
        ctx.fillStyle = '#2563EB';
        ctx.fill();
        if (u.avatarUrl && !avatarLoading[u.avatarUrl]) {
          avatarLoading[u.avatarUrl] = true;
          const img = wx.createImage();
          img.onload = () => {
            delete avatarLoading[u.avatarUrl];
            const keys = Object.keys(avatarCache);
            if (keys.length >= MAX_AVATAR_CACHE) {
              delete avatarCache[keys[0]];
            }
            avatarCache[u.avatarUrl] = img;
            renderList(items, title);
          };
          img.onerror = () => {
            delete avatarLoading[u.avatarUrl];
          };
          img.src = u.avatarUrl;
        }
      }

      // 昵称与关卡
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 24px sans-serif';
      const nick = (u.nickname || '微信好友').slice(0, 8);
      ctx.fillText(nick, 130, y + 34);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '18px sans-serif';
      ctx.fillText(`主线第 ${u.level || 1} 关`, 130, y + 60);

      // 最高分
      ctx.fillStyle = '#FFD447';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${u.score} 分`, W - 28, y + 46);
      ctx.textAlign = 'left';
    });
  }

  function parseCloudData(data) {
    return (data || [])
      .map((item) => {
        const kv = item.KVDataList || [];
        const scoreObj = kv.find((k) => k.key === 'score');
        const levelObj = kv.find((k) => k.key === 'level');
        return {
          nickname: item.nickname || '微信好友',
          avatarUrl: item.avatarUrl || '',
          score: Number(scoreObj ? scoreObj.value : 0),
          level: Number(levelObj ? levelObj.value : 1)
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  wx.onMessage((msg) => {
    if (!msg) return;
    if (msg.type === 'SHOW_RANK') {
      if (msg.tab === 'group' && msg.shareTicket && wx.getGroupCloudStorage) {
        wx.getGroupCloudStorage({
          shareTicket: msg.shareTicket,
          keyList: ['score', 'level'],
          success: (res) => renderList(parseCloudData(res.data), '微信群排行榜'),
          fail: () => renderList([], '从微信群卡片进入即可查看群排行')
        });
      } else if (wx.getFriendCloudStorage) {
        wx.getFriendCloudStorage({
          keyList: ['score', 'level'],
          success: (res) => renderList(parseCloudData(res.data), '微信好友排行榜'),
          fail: () => renderList([], '好友榜加载中...')
        });
      }
    }
  });
}
