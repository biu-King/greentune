<!--
  SR-DevBox 开发者效率工具箱
  @author     Zhu Rui
  @website    https://srdevbox.com
  @email      30501250@qq.com
  @copyright  © 2026 Zhu Rui. All Rights Reserved.

  本文件为 SR-DevBox 项目的组成部分，版权归作者 Zhu Rui 所有。
  未经书面许可，禁止以任何形式复制、修改、分发或用于商业目的。
-->
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <!-- 百度统计代码 -->
    <script>
    var _hmt = _hmt || [];
    (function() {
      var hm = document.createElement("script");
      hm.src = "https://hm.baidu.com/hm.js?37c5bb4b3fa10f4e33a348815354f9ac";
      var s = document.getElementsByTagName("script")[0]; 
      s.parentNode.insertBefore(hm, s);
    })();
    </script>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>SR-devbox - 粒子在线生成工具与 WebGL 在线视觉生成工具集</title>
    <meta name="baidu-site-verification" content="codeva-CrN5nmmJPr" />
    <meta name="description" content="SR-devbox 是一个基于 WebGL/Three.js 的极致三维粒子特效制作与粒子在线生成工具。集成三维 Shader 编辑、粒子多帧形变编辑、发光粒子生成、毛玻璃卡片样式配置等高性能视觉引擎工具。">
    <meta name="keywords" content="粒子在线生成工具, 粒子特效制作, WebGL特效, Three.js粒子, 粒子形变编辑器, 发光粒子生成, 毛玻璃编辑器, ShaderLab, 前端效率工具">
    
    <!-- JSON-LD 结构化数据 -->
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": "SR-devbox",
      "description": "基于 WebGL/Three.js 的极致三维粒子艺术创作与前端效率设计工具集。",
      "applicationCategory": "DeveloperApplication",
      "operatingSystem": "All",
      "browserRequirements": "Requires WebGL compatible browser",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD"
      }
    }
    </script>

    <!-- 字体样式库 -->
    
    
    <!-- 统一导航组件样式 -->
    
    
    <!-- 本地自定义页面样式 -->
    
  <script type="module" crossorigin src="./assets/index-77c7fbbb.js"></script>
  <link rel="modulepreload" crossorigin href="./assets/modulepreload-polyfill-2ad73d06.js">
  <link rel="stylesheet" href="./assets/index-ab923168.css">
  <link rel="stylesheet" href="./assets/fonts-b9156eee.css">
  <link rel="stylesheet" href="./assets/common-nav-9c1aa4dc.css">
</head>
<body>

    <!-- WebGL Canvas Background -->
    <div id="webgl-canvas-container">
        <canvas id="webgl-canvas"></canvas>
    </div>

    <!-- Sci-Fi HUD Overlay grids -->
    <header class="hud-header">
        <a href="http://srdevbox.com" target="_blank" class="logo-container">
            <img src="./assets/logo2-a96057bb.svg" alt="SR-devbox 粒子在线生成与特效制作工具" class="logo-icon">
            <span class="logo-text">SR-devbox</span>
        </a>
        
          <div class="nav-links">
            <a href="/SR-ShaderLab" class="nav-link-item">着色器生成器</a>
            <a href="/SR-Morph" class="nav-link-item">粒子形变</a>
            <a href="/SR-particle" class="nav-link-item">发光粒子</a>
            <a href="/SR-glass" class="nav-link-item">毛玻璃样式</a>
            <a href="/SR-Art" class="nav-link-item nav-link-art">
              <span class="art-text">绘境</span>
            </a>
            <a href="/sr-glsl/" class="nav-link-item nav-link-glsl">
              <span class="glsl-text">GLSL 鉴赏</span>
            </a>
        </div>
    </header>

    <!-- HUD Left Sidebar -->
    <div class="hud-sidebar-left">
        <div class="hud-bar">
            <span>活动核心</span>
            <span class="hud-highlight" id="hudActiveShape">欢迎页</span>
        </div>
        <div class="hud-line"></div>
        <div class="hud-bar">
            <span>坐标</span>
            <span id="hudCoords" class="hud-highlight" style="font-size: 9px; line-height:1.4;">X: 0.00<br>Y: 0.00</span>
        </div>
    </div>

    <!-- HUD Bottom Footer -->
    <footer class="hud-footer">
        <div class="hud-footer-left">
            <div class="hud-dot"></div>
            <span>引擎状态: 活跃</span>
            <span style="margin-left: 20px; color: rgba(255, 255, 255, 0.45); pointer-events: auto;">
                © 2026 Zhu Rui. All Rights Reserved. 源码及设计受版权保护。
            </span>
        </div>
        <div class="hud-footer-middle">
            <div class="hud-progress-container" title="滚动进度">
                <div class="hud-progress-bar" id="hudProgressBar"></div>
            </div>
        </div>
        <div class="hud-footer-right">
            <button class="sound-toggle-btn" id="soundToggleBtn" title="切换声音反馈">
                <i data-lucide="volume-x"></i>
                <span class="sound-status" style="margin-left: 5px;">音频: 关</span>
            </button>
            <span id="hudFPS">帧率: --</span>
        </div>
    </footer>

    <!-- Main Scroll Content container -->
    <div class="scroll-container">
        
        <!-- Section 0: Welcome Section -->
        <section class="section left-align" style="justify-content: center;">
            <div class="card-perspective fade-in-section">
                <div class="glass-card intro-card">
                    <a href="http://srdevbox.com" target="_blank" class="welcome-logo-wrapper" style="display: flex; justify-content: center; align-items: center; gap: 14px; margin-bottom: 24px; text-decoration: none;">
                        <img src="./assets/logo2-a96057bb.svg" alt="SR-devbox 粒子在线生成与特效制作工具 Logo" class="logo-icon" style="width: 48px; height: 48px; filter: drop-shadow(0 0 10px var(--primary));">
                        <h1 style="margin: 0; padding: 0; font-size: 20px; font-weight: 800; letter-spacing: 3px; background: linear-gradient(90deg, #00f0ff, #ff007f); -webkit-background-clip: text; -webkit-text-fill-color: transparent; line-height: normal;">SR-DEVBOX</h1>
                    </a>
                    <h2 class="section-title">SR-devbox</h2>
                    <p class="section-desc">
                        融合了三维着色器编辑、粒子多帧形变、发光粒子在线生成与散布、毛玻璃拟态界面配置的一站式极致 WebGL 粒子特效制作与视觉生成工具集。
                    </p>
                    <button class="card-action-btn" id="exploreBtn">
                        开始探索时空隧道 <i data-lucide="chevron-down"></i>
                    </button>
                </div>
            </div>
        </section>

        <!-- Section 1: SR-ShaderLab -->
        <section class="section left-align" id="sec-shaderlab">
            <div class="card-perspective fade-in-section">
                <div class="glass-card">
                    <div class="section-index">01 / 着色器生成器</div>
                    <h2 class="section-title">SR-ShaderLab</h2>
                    <p class="section-desc">
                        在线三维片元着色器可视化编辑器。支持流光、溶解、丁达尔光、呼吸渐变等十余种高品质预设特效；配有钢编绘制工具绘制任意矢量遮罩，一键打包生成 GLSL 代码与单 HTML 容器。
                    </p>
                    <div class="card-features">
                        <span class="feature-tag"><i data-lucide="code"></i> 片元着色器</span>
                        <span class="feature-tag"><i data-lucide="pen-tool"></i> 钢笔矢量蒙版</span>
                        <span class="feature-tag"><i data-lucide="download"></i> GLSL / HTML 导出</span>
                    </div>
                    
                    <!-- ShaderLab Playground -->
                    <div class="hud-panel-title">背景星云预设</div>
                    <div class="preset-grid-mini" id="shaderlab-presets">
                        <button class="preset-btn-mini active" data-nebula="cyber">流光星云</button>
                        <button class="preset-btn-mini" data-nebula="dark">暗物质</button>
                        <button class="preset-btn-mini" data-nebula="supernova">超新星</button>
                    </div>

                    <a href="/SR-ShaderLab" class="card-action-btn" target="_blank">
                        进入着色器实验室 <i data-lucide="arrow-right"></i>
                    </a>
                </div>
            </div>
        </section>

        <!-- Section 2: SR-Morph -->
        <section class="section right-align">
            <div class="card-perspective fade-in-section">
                <div class="glass-card">
                    <div class="section-index">02 / 粒子形变</div>
                    <h2 class="section-title">SR-Morph Editor</h2>
                    <p class="section-desc">
                        三维粒子形态多帧渐变与时间轴编辑器。可视化配置多帧粒子坐标与体积场，内置球体、圆柱、圆环、文字等基础形态；搭配专业级时间轴帧排序，生成高性能 morph 形变过渡脚本。
                    </p>
                    <div class="card-features">
                        <span class="feature-tag"><i data-lucide="git-commit"></i> 时间轴多帧编辑</span>
                        <span class="feature-tag"><i data-lucide="type"></i> 文本矢量粒子化</span>
                        <span class="feature-tag"><i data-lucide="box"></i> 3D GLB 顶点提取</span>
                    </div>

                    <!-- Morph Playground -->
                    <div class="hud-panel-title">粒子形态直接变换</div>
                    <div class="preset-grid-mini" id="morph-shapes" style="grid-template-columns: repeat(3, 1fr); gap: 6px;">
                        <button class="preset-btn-mini" data-shape="0">星系</button>
                        <button class="preset-btn-mini" data-shape="1">海浪</button>
                        <button class="preset-btn-mini" data-shape="2">圆环</button>
                        <button class="preset-btn-mini" data-shape="3">双螺旋</button>
                        <button class="preset-btn-mini" data-shape="4">网状结构</button>
                    </div>
                    <div class="slider-row">
                        <div class="slider-label"><span>粒子大小</span><span id="val-morph-size">0.5</span></div>
                        <input type="range" class="tech-slider" id="slider-morph-size" min="0.2" max="4.0" step="0.1" value="0.5">
                    </div>
                    <div class="slider-row" style="margin-bottom: 20px;">
                        <div class="slider-label"><span>噪点抖动</span><span id="val-morph-jitter">0.3</span></div>
                        <input type="range" class="tech-slider" id="slider-morph-jitter" min="0.0" max="3.0" step="0.1" value="0.3">
                    </div>

                    <a href="/SR-Morph" class="card-action-btn" target="_blank">
                        进入形态编辑器 <i data-lucide="arrow-right"></i>
                    </a>
                </div>
            </div>
        </section>

        <!-- Section 3: SR-Particle -->
        <section class="section left-align">
            <div class="card-perspective fade-in-section">
                <div class="glass-card">
                    <div class="section-index">03 / 发光粒子</div>
                    <h2 class="section-title">SR-Particle</h2>
                    <p class="section-desc">
                        轻量级高性能 WebGL 发光粒子背景与形态控制器。内置丰富的旋转力场、漩涡环流和噪声漂移；支持对粒子色彩空间、生命衰减和动态大小进行毫秒级精细微调。
                    </p>
                    <div class="card-features">
                        <span class="feature-tag"><i data-lucide="sun"></i> 软发光材质渲染</span>
                        <span class="feature-tag"><i data-lucide="wind"></i> 向量流场驱动</span>
                        <span class="feature-tag"><i data-lucide="sliders"></i> 50+ 参数精细控制</span>
                    </div>

                    <!-- Particle Playground -->
                    <div class="hud-panel-title">力场物理参数微调</div>
                    <div class="slider-row">
                        <div class="slider-label"><span>力场自转转速</span><span id="val-part-spin">1.0</span></div>
                        <input type="range" class="tech-slider" id="slider-part-spin" min="-3.0" max="3.0" step="0.2" value="1.0">
                    </div>
                    <div class="slider-row" style="margin-bottom: 20px;">
                        <div class="slider-label"><span>过渡分散强度</span><span id="val-part-disp">2</span></div>
                        <input type="range" class="tech-slider" id="slider-part-disp" min="0.0" max="40.0" step="1.0" value="2">
                    </div>

                    <a href="/SR-particle" class="card-action-btn" target="_blank">
                        进入发光粒子生成器 <i data-lucide="arrow-right"></i>
                    </a>
                </div>
            </div>
        </section>



        <!-- Section 5: Glassmorphism Card Suite -->
        <section class="section right-align">
            <div class="card-perspective fade-in-section">
                <div class="glass-card">
                    <div class="section-index">04 / 毛玻璃样式</div>
                    <h2 class="section-title">Glassmorphism</h2>
                    <p class="section-desc">
                        磨砂玻璃（玻璃拟态）卡片样式编辑器与展示模版。基于 CSS 阴影与 backdrop-filter 滤镜，调节边缘反射、噪点粗糙度、模糊半径和光源色温，一键复制代码并查看磨砂背景落地演示。
                    </p>
                    <div class="card-features">
                        <span class="feature-tag"><i data-lucide="layers"></i> CSS 背景滤镜</span>
                        <span class="feature-tag"><i data-lucide="palette"></i> 磨砂噪点拟真</span>
                        <span class="feature-tag"><i data-lucide="layout"></i> 响应式网格布局</span>
                    </div>

                    <!-- Glassmorphism Live Sandbox -->
                    <div class="hud-panel-title">毛玻璃实时样式沙盒</div>
                    <div class="slider-row">
                        <div class="slider-label"><span>模糊半径</span><span id="val-glass-blur">24px</span></div>
                        <input type="range" class="tech-slider" id="slider-glass-blur" min="5" max="50" step="1" value="24">
                    </div>
                    <div class="slider-row" style="margin-bottom: 20px;">
                        <div class="slider-label"><span>背景不透明度</span><span id="val-glass-opacity">45%</span></div>
                        <input type="range" class="tech-slider" id="slider-glass-opacity" min="10" max="90" step="5" value="45">
                    </div>


                    <div class="dual-btn-group">
                        <a href="/SR-glass" class="card-action-btn" target="_blank">
                            样式编辑器 <i data-lucide="sliders"></i>
                        </a>
                        <a href="/maoboli" class="card-action-btn" target="_blank">
                            落地演示模板 <i data-lucide="layout"></i>
                        </a>
                    </div>
                </div>
            </div>
        </section>

        <!-- Section 6: Particle Finale -->
        <section class="section finale-section" id="sec-finale">
            <div class="finale-content">
                <h2 class="section-title finale-title">粒子终章</h2>
            </div>
        </section>

    </div>

    <!-- Dependency scripts (Local) -->
    <script src="vendor/three/three.min.js"></script>
    <script src="vendor/lucide/lucide.js"></script>
    
    <!-- Core logic script -->
    

    <script>
        // Initialize Lucide icons
        lucide.createIcons();

        // Smooth scroll explorer
        document.getElementById('exploreBtn').addEventListener('click', (e) => {
            e.preventDefault();
            const target = document.getElementById('sec-shaderlab');
            if (target) {
                target.scrollIntoView({ behavior: 'smooth' });
            }
        });
    </script>
</body>
</html>
