## 1 SR-particle
【证】Vite 打包的 ES module 业务包（particle-generator-*.js，378KB）+全局 UMD 版 three.min.js（608KB，2022 版权头、含 SRGBColorSpace，推测 r15x；其 Points/ShaderMaterial 写法与 r128 兼容）。自定义 ShaderMaterial：position/color/size 三属性+canvas 径向柔光贴图（圆/星/环/SVG），顶点 gl_PointSize=size·460/−mv.z 透视衰减，片元=贴图α×顶点色，Additive/Normal 切换；DPR 上限 2。包内预设默认值：飘雪 10600 粒、size1.5、盒 50×10×50、重力9.2、风−0.7、湍流0.8、α0.7、柔边0.85；星空 7100、球半径25、速度0、自转；星系 9900、8 色调色板、自转0.3；波浪 9700、3 层。波浪为固定网格 cols≈√(2N)，每帧 y=Σsin(距离·系数−t·波速)·振幅（振幅=spread·0.1），分涟漪/平行；其余用 JS Float32 速度数组做重力/风/湍流积分、生命到期重置。
【建议】r128 同构自研：雪=盒内下落+sin 横摆+回顶；星空=球面均匀随机+整体慢转；星系=分支螺旋（半径分布+分支角+散度、Y 压扁、核暖缘冷 additive）；波浪=网格多层 sin。7k–10k 粒、DPR≤2、单个 Points 一次绘制。

## 2 yinyueku / gequhai
【证】yinyueku.cn 为 MKOnlinePlayer 二开，api.php 支持 types=search/url/pic/lyric，参数 name/pages/count 或 id/source/sign；实测 GET 带 callback、任意 Origin 且无 Referer 均返回 JSONP：搜索结果 source=tencent，含 sign 与 quark_ref 时效令牌；types=url 再返回 aqqmusic.tc.qq.com 的 vkey 临时 mp3。无 ACAO，fetch/XHR 跨域被拦，但 script 标签 JSONP 可用（其本站即如此）。gequhai.com：搜索为服务端渲染 /search?s=&page=；POST /api/s 仅触发建索引 {code:1}，需轮询 /api/query-map；播放页 /play/{id} 用 APlayer，POST /api/music 取链，实测带会话 Cookie 和站点自带请求头仍返回 {"code":403,"msg":"访问异常"}，另有 429 限流，无 CORS。
【建议】纯静态可用 JSONP 接 yinyueku 做 demo，但签名时效/改版即断、无 SLA；两站均为未授权聚合腾讯/网易等音源，公开传播或商用有侵权风险。gequhai 直连放弃。Spring Boot 代理的价值仅在同源化、缓存、限流与隐藏来源，不解决版权，建议仅限个人学习；正式项目换自有/CC/授权曲库。

## 3 Pixabay 音乐
【证】官方 API 文档仅 /api/（图片）与 /api/videos/（视频），无 music 端点；需 key，限 100 次/60 秒、结果缓存 24h、支持 JSONP。音频文件实际托管 cdn.pixabay.com/audio/年/月/日/audio_<hash>.mp3（实测有效链接返回 200 audio/mpeg，错误 hash 返回 403；无 ACAO，audio 标签可直接播，WebAudio 分析需代理）。Pixabay Content License：可免费商用、免署名、可修改；不得单独转售/再分发音频文件，部分曲目登记 Content ID 可能触发声明；官方仅明确视频可嵌入、图片禁永久热链，音频热链未获授权。
【建议】可作合法 BGM：下载后自托管或对象存储并留存授权记录，勿热链、勿做成音乐转售；站内搜索音乐只能手动或用第三方索引。

## 4 lyricvideomaker
【证】其指南显示 AI 听人声自动对齐的是行级时间轴字幕。可借鉴：①深暗背景+粗白字强对比，大字居中为画面主体（或小字低位让背景主导）；②一句短行、按乐句切分、旧句及时退场；③背景随情绪做单一缓慢光影或逐句叙事（唱雨显雨），忌繁忙闪烁压文字；④质感关键词化：水墨晕染、胶片颗粒、纸张玻璃、霓虹夜色；⑤手机视距检验+居中安全区，竖屏 9:16 避开 UI 遮挡。未找到逐字卡拉 OK 效果的直接证据。
【建议】当前行白色高亮放大、邻行降透明灰化（与现有截图一致），切换加 200–300ms 淡入上移；粒子随频谱/节拍轻动；叠加暗角与颗粒层；逐字填充高亮属推测方案，可用 LRC 时间戳自行实现。
