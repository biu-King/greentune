/**************************************************
 * MKOnlinePlayer v2.4
 * 封装函数及UI交互模块
 * 编写：mengkun(https://mkblog.cn)
 * 时间：2018-3-11
 *************************************************/
// 判断是否是移动设备
var isMobile = {  
    Android: function() {  
        return navigator.userAgent.match(/Android/i) ? true : false;  
    },  
    BlackBerry: function() {  
        return navigator.userAgent.match(/BlackBerry/i) ? true : false;  
    },  
    iOS: function() {  
        return navigator.userAgent.match(/iPhone|iPad|iPod/i) ? true : false;  
    },  
    Windows: function() {  
        return navigator.userAgent.match(/IEMobile/i) ? true : false;  
    },  
    any: function() {
        return (isMobile.Android() || isMobile.BlackBerry() || isMobile.iOS() || isMobile.Windows());  
    }
};

// 全局显示歌单titile
var g_sheetTitle = '默认歌单';

$(function(){
    if(mkPlayer.debug) {
        console.warn('播放器调试模式已开启，正常使用时请在 js/player.js 中按说明关闭调试模式');
    };
    
    rem.isMobile = isMobile.any();      // 判断是否是移动设备
    rem.webTitle = document.title;      // 记录页面原本的标题
    rem.errCount = 0;                   // 连续播放失败的歌曲数归零
    
    initProgress();     // 初始化音量条、进度条（进度条初始化要在 Audio 前，别问我为什么……）
    initAudio();    // 初始化 audio 标签，事件绑定

    rem.sheetList = $("#sheet");
    rem.mainList = $("#main-list");

    //不使用滚动插件
    /*if(rem.isMobile) {  // 加了滚动条插件和没加滚动条插件所操作的对象是不一样的
        rem.sheetList = $("#sheet");
        rem.mainList = $("#main-list");
    } else {
        // 滚动条初始化(只在非移动端启用滚动条控件)
        $("#main-list,#sheet").mCustomScrollbar({
            theme:"minimal",
            advanced:{
                updateOnContentResize: true // 数据更新后自动刷新滚动条
            }
        });
        
        rem.sheetList = $("#sheet .mCSB_container");
        rem.mainList = $("#main-list .mCSB_container");  
    };*/
    
    addListhead(g_sheetTitle);  // 列表头
    addListbar("loading");  // 列表加载中
    
    // 顶部按钮点击处理
    $(".btn").click(function(){
        switch($(this).data("action")) {
            case "player":    // 播放器
                dataBox("player");
            break;
            case "search":  // 搜索
                searchBox();
            break;
            
            case "playing": // 正在播放
                loadList(1); // 显示正在播放列表
            break;
            case "sheet":   // 播放列表
                dataBox("sheet");    // 在主界面显示出音乐专辑
            break;
        };
    });
    
    // 列表项双击播放
    $(".music-list").on("dblclick",".list-item", function() {
        var num = parseInt($(this).data("no"));
        if(isNaN(num)) return false;
        listClick(num);
    });
    
    // 移动端列表项单击播放
    $(".music-list").on("click",".list-item", function() {
        if(rem.isMobile) {
            var num = parseInt($(this).data("no"));
            if(isNaN(num)) return false;
            listClick(num);
        };
    });
    
    // 小屏幕点击右侧小点查看歌曲详细信息
    $(".music-list").on("click",".list-mobile-menu", function() {
        var num = parseInt($(this).parent().data("no"));
        musicInfo(rem.dislist, num);
        return false;
    });
    
    // 列表鼠标移过显示对应的操作按钮
    $(".music-list").on("mousemove",".list-item", function() {
        var num = parseInt($(this).data("no"));
        if(isNaN(num)) return false;
        // 还没有追加菜单则加上菜单
        if(!$(this).data("loadmenu")) {
            var target = $(this).find(".music-name");
            var html = '<span class="music-name-cult">' + 
            target.html() + 
            '</span>' +
            '<div class="list-menu" data-no="' + num + '">' +
                '<span class="list-icon icon-play" data-function="play" title="点击播放这首歌"></span>' +
                '<span class="list-icon icon-download" data-function="download" title="点击下载这首歌"></span>' +
                '<span class="list-icon icon-share" data-function="share" title="点击分享这首歌"></span>' +
            '</div>';
            target.html(html);
            $(this).data("loadmenu", true);
        };
    });
    
    // 列表中的菜单点击
    $(".music-list").on("click",".icon-play,.icon-download,.icon-share", function() {
        var num = parseInt($(this).parent().data("no"));
        if(isNaN(num)) return false;
        switch($(this).data("function")) {
            case "play":    // 播放
                listClick(num);     // 调用列表点击处理函数
            break;
            case "download":    // 下载
                ajaxUrl(musicList[rem.dislist].item[num], download);
            break;
            case "share":   // 分享
                // ajax 请求数据
                ajaxUrl(musicList[rem.dislist].item[num], ajaxShare);
            break;
        };
        return true;
    });
    
    // 点击加载更多
    $(".music-list").on("click",".list-loadmore", function() {
        $(".list-loadmore").removeClass('list-loadmore');
        $(".list-loadmore").html('加载中...');
        ajaxSearch();
    });
    
    // 点击专辑显示专辑歌曲
    $("#sheet").on("click",".music_co,.music_ti", function() {
        var num = parseInt($(this).parent().data("no"));
        // 是用户列表，但是还没有加载数据
        if(musicList[num].item.length === 0 && musicList[num].creatorID) {
            layer.msg('列表读取中...', {icon: 16,shade: 0.01,time: 500}); // 0代表加载的风格，支持0-2
            // ajax加载数据
            ajaxPlayList(musicList[num].source, musicList[num].id, musicList[num].name, musicList[num].cover, num, loadList);
            return true;
        };
        loadList(num);
    });
   
    //搜索当前专辑所有歌曲
    $(".music-list").on("click", ".music-album", function () {
        rem.loadPage = 1; // 已加载页数复位
        rem.wd = $(this).html(); // 搜索词
	rem.wd = rem.wd.replace(/<i[^>]*>.*<\/i>/g, '');
        if (rem.wd == '专辑') return;
        layer.confirm('搜索当前专辑[<span class="wdname wdalbumname">'+rem.wd+'</span>]所有歌曲？', {
            btn: ['确定', '取消'],shadeClose: true,title: '搜索专辑' //按钮
        }, function () {
            ajaxSearch(); // 加载搜索结果
        }, function () {
           return;
        });
    });

    //搜索当前歌手所有歌曲
    $(".music-list").on("click", ".auth-name", function () {
        rem.loadPage = 1; // 已加载页数复位
        rem.wd = $(this).html(); // 搜索词
	rem.wd = rem.wd.replace(/<i[^>]*>.*<\/i>/g, '');
        if (rem.wd == '歌手') return;
        layer.confirm('搜索当前歌手[<span class="wdname wdauthname">'+rem.wd +'</span>]所有歌曲？', {
	    btn: ['确定', '取消'],shadeClose: true,title: '搜索歌手' //按钮
        }, function () {
            ajaxSearch(); // 加载搜索结果
        }, function () {
            return;
        });
    });
    


    // 点击同步云音乐
    $("#sheet").on("click",".login-in", function() {
        var tmpHtml = '<form onSubmit="return uidSubmit()"><div id="search-area">' + 
    '    <div class="search-group">' + 
    '        <input type="text" name="wd" id="uid-wd" placeholder="" autofocus required>' + 
    '        <button class="uid-submit" type="submit">同 步</button>' + 
    '    </div>' + 
    '    <div class="radio-group" id="uid-source" style="padding-right: 90px">' + 
    '       <label><input class="radio_type" type="radio" name="source" value="netease" checked=""><img class="tb" src="./images/type/wy.svg"/> <span style="font-size:14px;position:fixed;margin:8px">网易音乐UID</span></label>' + 
    '       <label><input class="radio_type" type="radio" name="source" value="tencent"><img class="tb" src="./images/type/qq.svg"/> <span style="font-size:14px;position:fixed;margin:8px">QQ音乐QQ号</span></label>' +
    '   </div>' + 
    '</div></form>';
    layer.open({
        type: 1,
        title: '同步歌单', // 不显示标题
        shade: 0.5,    // 遮罩颜色深度
        shadeClose: true,
        content: tmpHtml,
        cancel: function(){
        }
    });
    // 恢复上一次的输入
    $("#uid-wd").focus().val(rem.uid);
    $("#uid-source input[name='source'][value='" + rem.uidsource + "']").prop("checked", "checked");
    /*
        layer.prompt(
        {
            title: '请输入您的网易云音乐UID(用户id)',
            // value: '',  // 默认
            btn: ['确定', '取消', '帮助'],
            btn3: function(index, layero){
                layer.open({
                    title: '如何获取您的网易云音乐UID？'
                    ,shade: 0.6 //遮罩透明度
                    ,anim: 0 //0-6的动画形式，-1不开启
                    ,content: 
                    '1、首先<a style="color:#fde510" href="https://music.163.com/" target="_blank">(https://music.163.com/)</a>打开网易云音乐官网<br>' +
                    '2、然后登录您的账号<br>' + 
                    '3、点击您的头像&nbsp;&nbsp;>&nbsp;&nbsp;我的主页<br>' + 
                    '4、此时<span style="color:#cdcd39">浏览器地址栏</span> <span style="color:#00e2ff">/user/home?id=</span><span style="color:white;background:#ff246f;border-radius:5px;paddding:1px 4px;">数字</span><br>红色标记内的数字，就是您的网易云音乐用户UID'
                });  
            }
        },
        function(val, index){   // 输入后的回调函数
            if(isNaN(val)) {
                layer.msg('uid 只能是数字',{anim: 6});
                return false;
            };
            layer.close(index);     // 关闭输入框
            ajaxUserList(val);
        });
        */
    });
    
    // 刷新用户列表
    $("#sheet").on("click",".login-refresh", function() {
        playerSavedata('ulist', '');
        layer.msg('刷新歌单');
        clearUserlist();
        insertCustomDivAfterdef();
    });
    
    // 退出登录
    $("#sheet").on("click",".login-out", function() {
        playerSavedata('uid', '');
        playerSavedata('ulist', '');
        layer.msg('已退出');
        clearUserlist();
    });
    
    // 播放、暂停按钮的处理
    $("#music-info").click(function(){
        if(rem.playid === undefined) {
            layer.msg('请先播放歌曲');
            return false;
        };
        
        musicInfo(rem.playlist, rem.playid);
    });
    
    // 播放、暂停按钮的处理
    $(".btn-play").click(function(){
        pause();
    });
    
    // 循环顺序的处理
    $(".btn-order").click(function(){
        orderChange();
    });
    // 上一首歌
    $(".btn-prev").click(function(){
        prevMusic();
    });
    
    // 下一首
    $(".btn-next").click(function(){
        nextMusic();
    });
    
    // 静音按钮点击事件
    $(".btn-quiet").click(function(){
        var oldVol;     // 之前的音量值
        if($(this).is('.btn-state-quiet')) {
            oldVol = $(this).data("volume");
            oldVol = oldVol? oldVol: (rem.isMobile? 1: mkPlayer.volume);  // 没找到记录的音量，则重置为默认音量
            $(this).removeClass("btn-state-quiet");     // 取消静音
        } else {
            oldVol = volume_bar.percent;
            $(this).addClass("btn-state-quiet");        // 开启静音
            $(this).data("volume", oldVol); // 记录当前音量值
            oldVol = 0;
        };
        playerSavedata('volume', oldVol); // 存储音量信息
        volume_bar.goto(oldVol);    // 刷新音量显示
        if(rem.audio[0] !== undefined) rem.audio[0].volume = oldVol;  // 应用音量
    });
    
    if((mkPlayer.coverbg === true && !rem.isMobile) || (mkPlayer.mcoverbg === true && rem.isMobile)) { // 开启了封面背景
    
        if(rem.isMobile) {  // 移动端采用另一种模糊方案
            $('#blur-img').html('<div class="blured-img" id="mobile-blur"></div><div class="blur-mask mobile-mask"></div>');
        } else {
            // 背景图片初始化
            $('#blur-img').backgroundBlur({
                // imageURL : '', // URL to the image that will be used for blurring
                blurAmount : 100, // 模糊度
                imageClass : 'blured-img', // 背景区应用样式
                overlayClass : 'blur-mask', // 覆盖背景区class，可用于遮罩或额外的效果
                // duration: 0, // 图片淡出时间
                endOpacity : 1 // 图像最终的不透明度
            });
        };
        
        $('.blur-mask').fadeIn(1000);   // 遮罩层淡出
    };
    
    // 图片加载失败处理
    $('img').error(function(){
        $(this).attr('src', 'images/player_cover.svg');
    });
    
    // 初始化播放列表
    initList(); 
});


// 自定义链接
function netease(){
    window.open('https://music.163.com/')
}
function blog(){
    window.open('https://www.yinyueku.cn/')
};
function wall(){
    location.reload()
};
function github(){
    window.open('https://github.com/mengkunsoft/MKOnlineMusicPlayer')
};

// 展现系统列表中任意首歌的歌曲信息
function musicInfo(list, index) {
    var music = musicList[list].item[index];
    var tempStr = '<span class="info-title">歌名：</span>' + music.name + 
    '<br><span class="info-title">歌手：</span>' + music.artist + 
    '<br><span class="info-title">专辑：</span>' + music.album;
    
    if(list == rem.playlist && index == rem.playid) {   // 当前正在播放这首歌，那么还可以顺便获取一下时长。。
        tempStr += '<br><span class="info-title">时长：</span>' + formatTime(rem.audio[0].duration);
    };
    
    tempStr += '<br><span class="info-title">下载：</span>' +
    '<span class="info-btn info-down" onclick="thisDownload(this)" data-list="' + list + '" data-index="' + index + '">歌曲</span>' + 
    '<span style="margin-left: 10px" class="info-btn info-wai" onclick="thisShare(this)" data-list="' + list + '" data-index="' + index + '">外链</span>' +
    '<span style="margin-left: 10px" class="info-btn info-lyricdown" onclick="thisDownloadLyric(this)" data-list="' + list + '" data-index="' + index + '">歌词</span>';
    
    layer.open({
        type: 0,
        shade: 0.5,
	    shadeClose: true,
        title: false,
        btn: false,
        content: tempStr,
        success: function(layero) {
            if (window.quarkMusic) window.quarkMusic.lookup(music, layero[0]);
        }
    });
    
    if(mkPlayer.debug) {
        console.info('id: "' + music.id + '",\n' + 
        'name: "' + music.name + '",\n' +
        'artist: "' + music.artist + '",\n' +
        'album: "' + music.album + '",\n' +
        'source: "' + music.source + '",\n' +
        'url_id: "' + music.url_id + '",\n' + 
        'pic_id: "' + music.pic_id + '",\n' + 
        'lyric_id: "' + music.lyric_id + '",\n' + 
        'pic: "' + music.pic + '",\n' +
        'url: ""');
        // 'url: "' + music.url + '"');
    };
};

// 搜索提交
function searchSubmit() {
    var wd = $("#search-wd").val();
    if(!wd) {
        layer.msg('搜索内容不能为空', {anim:6, offset: 't'});
        $("#search-wd").focus();
        return false;
    };
    rem.source = $("#music-source input[name='source']:checked").val();
    
    layer.closeAll('page');     // 关闭搜索框
    
    rem.loadPage = 1;   // 已加载页数复位
    rem.wd = wd;    // 搜索词
    ajaxSearch();   // 加载搜索结果
    return false;
};

// 同步提交
function uidSubmit() {
    var wd = $("#uid-wd").val();
    if(!wd) {
        layer.msg('用户ID不能为空', {anim:6, offset: 't'});
        $("#uid-wd").focus();
        return false;
    };
    rem.uidsource = $("#uid-source input[name='source']:checked").val();
    rem.uid = wd;
    layer.closeAll('page');     // 关闭搜索框
    ajaxUserList(rem.uid);
    return false;
};

// 下载正在播放的这首歌
function thisDownload(obj) {
    var modal = obj.closest(".layui-layer");
    ajaxUrl(musicList[$(obj).data("list")].item[$(obj).data("index")], function(music) {
        download(music, modal);
    });
};

// 分享正在播放的这首歌
function thisShare(obj) {
    ajaxUrl(musicList[$(obj).data("list")].item[$(obj).data("index")], ajaxShare);
};

// 下载歌词
// 下载正在播放的这首歌词
function thisDownloadLyric(obj) {
    ajaxLyric(musicList[$(obj).data("list")].item[$(obj).data("index")], downloadLyric, 1);
}

// 下载歌曲
// 参数：包含歌曲信息的数组
function download(music, modal) {
    if(music.url == 'err' || music.url == "" || music.url == null) {
        layer.msg('这首歌不支持下载');
        return;
    };
    openDownloadDialog(music.url, music.name + ' - ' + music.artist + '.mp3');
    if (modal && window.quarkMusic) window.quarkMusic.collect(music.quark_ref, modal);
};

// 下载歌曲（改写直接下载，不是新窗口打开）
function openDownloadDialog(url, saveName) {
    // 检查是否为 IE 浏览器
    if (window.navigator && window.navigator.msSaveOrOpenBlob) {
        // IE 使用 XMLHttpRequest 下载文件
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'blob';
        xhr.onload = function() {
            if (xhr.status === 200) {
                var blob = xhr.response;
                window.navigator.msSaveOrOpenBlob(blob, saveName || 'download'); // IE 专用方法
            }
        };
        xhr.send();
    } else {
        // 其他现代浏览器使用 fetch 和 blob
        fetch(url)
        .then(response => response.blob())
        .then(blob => {
            var aLink = document.createElement('a');
            aLink.href = window.URL.createObjectURL(blob); // 将 blob 转换为 URL
            aLink.download = saveName || 'download'; // 设置下载文件名

            // 创建点击事件并触发下载
            document.body.appendChild(aLink); // 将 aLink 添加到 DOM
            aLink.click(); // 触发点击下载
            document.body.removeChild(aLink); // 下载后移除 aLink

            // 释放 URL 对象
            window.URL.revokeObjectURL(aLink.href);
        })
        .catch(error => {
            console.error('下载文件时出错:', error);
        })
    };
	layer.msg('正在下载歌曲');
    layer.closeAll('loading')
};

// 下载歌词参数：包含歌曲信息的数组(第二个str为翻译歌词)
function downloadLyric(str,tstr, id, music) {
    if (id !== musicList[rem.playlist].item[rem.playid].lyric_id) {
        layer.msg('请播放此歌曲后再点击下载歌词');
        return;
    };
    layer.msg('正在下载歌词');
    exportRaw(music.name + ' - ' + music.artist + '.lrc', str + tstr);
    layer.closeAll('loading');
};

/**
 * js 把字符串保存为txt文件，并下载到本地
 * @param {*} obj 
 */
function fakeClick(obj) {
    var ev = document.createEvent("MouseEvents");
    ev.initMouseEvent("click", true, false, window, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
    obj.dispatchEvent(ev);
};

/**
 * 下载歌词用到
 * @param {*} name 
 * @param {*} data 
 */
function exportRaw(name, data) {
    var urlObject = window.URL || window.webkitURL || window;
    var export_blob = new Blob([data]);
    var save_link = document.createElementNS("http://www.w3.org/1999/xhtml", "a");
    save_link.href = urlObject.createObjectURL(export_blob);
    save_link.download = name;
    fakeClick(save_link);
};

// 获取外链的ajax回调函数
// 参数：包含音乐信息的数组
function ajaxShare(music) {
    if(music.url == 'err' || music.url == "" || music.url == null) {
        layer.msg('这首歌不支持外链获取');
        return;
    };
    
    var tmpHtml = '<p>' + music.artist + ' - ' + music.name + ' 的外链地址为：</p>' + 
    '<input class="share-url" onmouseover="this.focus();this.select()" value="' + music.url + '">' + 
    '<p class="share-tips">* 获取到的音乐外链有效期较短，请按需使用。</p>';
    
    layer.open({
        title: '歌曲外链分享'
        ,content: tmpHtml
    });
};

// 改变右侧封面图像
// 新的图像地址
function changeCover(music) {
    var img = music.pic;    // 获取歌曲封面
    var animate = false, imgload = false;
    
    if(!img) {  // 封面为空
        ajaxPic(music, changeCover);    // 获取歌曲封面图
        img = "images/b.svg";    // 使用临时占位图片
    };
    
    if(img == "err") {
        img = "images/player_cover.svg";
    } else {
        if(mkPlayer.mcoverbg === true && rem.isMobile)      // 移动端封面
        {    
            $("#music-cover").load(function(){
                $("#mobile-blur").css('background-image', 'url("' + img + '")');
            });
        }
        else if(mkPlayer.coverbg === true && !rem.isMobile)     // PC端封面
        { 
            $("#music-cover").load(function(){
                if(animate) {   // 渐变动画也已完成
                    $("#blur-img").backgroundBlur(img);    // 替换图像并淡出
                    $("#blur-img").animate({opacity:"0.4"}, 1000); // 背景更换特效
                } else {
                    imgload = true;     // 告诉下面的函数，图片已准备好
                };
            });
            
            // 渐变动画
            $("#blur-img").animate({opacity: "0.1"}, 800, function(){
                if(imgload) {   // 如果图片已经加载好了
                    $("#blur-img").backgroundBlur(img);    // 替换图像并淡出
                    $("#blur-img").animate({opacity:"0.7"}, 2000); // 背景更换特效
                } else {
                    animate = true;     // 等待图像加载完
                };
            });
        };
    };
    
    $("#music-cover").attr("src", img);     // 改变右侧封面
    $(".sheet-item[data-no='1'] .sheet-cover").attr('src', img);    // 改变正在播放列表的图像
};


// 向列表中载入某个播放列表
/**
 * 
 * @param {*} index  歌单的下标 1 为当前播放列表 2 为历史记录
 * @returns 
 */
//function loadList(index) {
function loadList(index, state){
    if(musicList[index].isloading === true) {
        layer.msg('列表读取中...', {icon: 16,shade: 0.01,time: 500});
        return true;
    };
    
    rem.dislist = index;     // 记录当前显示的列表

    dataBox("list");    // 在主界面显示出播放列表
    
    // 调试信息输出
    if(mkPlayer.debug) {
        if(musicList[index].id) {
            console.log('加载播放列表 ' + index + ' - ' + musicList[index].name + '\n' +
            'id: ' + musicList[index].id + ',\n' +
            'name: "' + musicList[index].name + '",\n' +
            'cover: "' + musicList[index].cover + '",\n' +
            'item: []');
        } else {
            console.log('加载播放列表 ' + index + ' - ' + musicList[index].name);
        };
    };
    
    rem.mainList.html('');   // 清空列表中原有的元素

    if(state == 'init' && playerReaddata('playing') && (typeof playerReaddata('playing')) == 'string' && JSON.parse(playerReaddata('playing')).name){
        g_sheetTitle = JSON.parse(playerReaddata('playing')).name;
    } else if( index != 1) {//  如果是当前播放列表
        g_sheetTitle = musicList[index].name;
    };

    addListhead(g_sheetTitle);
    musicList[index].item.length;

    if(musicList[index].item.length == 0) {
        addListbar("nodata");   // 列表中没有数据
    } else {
        
        // 逐项添加数据
        for(var i=0; i<musicList[index].item.length; i++) {
            var tmpMusic = musicList[index].item[i];
            
            addItem(i + 1, tmpMusic.name, tmpMusic.artist, tmpMusic.album);
            
            // 音乐链接均有有效期限制,重新显示列表时清空处理
            if(index == 1 || index == 2) tmpMusic.url = "";
        };
        
        // 列表加载完成后的处理
        if(index == 1 || index == 2) {    // 历史记录和正在播放列表允许清空
            addListbar("clear");    // 清空列表
        };
        
        if(rem.playlist === undefined) {    // 未曾播放过
            if(mkPlayer.autoplay == true) pause();  // 设置了自动播放，则自动播放
        } else {
            refreshList();  // 刷新列表，添加正在播放样式
        };
        if( index != 1 ) {
	    listToTop();    // 播放列表滚动到顶部
        }
    };
};

// 播放列表滚动到顶部
function listToTop() {
    $("#main-list").animate({scrollTop: 0}, 100);
    //不适用滚动条插件
    /*if(rem.isMobile) {
        $("#main-list").animate({scrollTop: 0}, 200);
    } else {
        $("#main-list").mCustomScrollbar("scrollTo", 0, "top");
    };*/
};

// 向列表中加入列表头
function addListhead(title) {
    var html = '<div class="sheetlistname">当前歌单 <i class="fa fa-caret-right "></i><span class="listname">'+ title +'</span>&nbsp;<span class="sheetplay"><i class="fa fa-play-circle"></i>播放全部</span></div><div class="list-item list-head">' +
    '    <span class="music-album">' +
    '        专辑' +
    '    </span>' +
    '    <span class="auth-name">' +
    '        歌手' +
    '    </span>' +
    '    <span class="music-name">' +
    '        歌曲' +
    '    </span>' +
    '</div>';
    rem.mainList.append(html);
    $(".btnplaying").addClass("active");
    $(".sheetplay").click(function(){
        listClick(0);  //播放全部从头开始
	    $(this).hide();
    });

};

// 列表中新增一项
// 参数：编号、名字、歌手、专辑
function addItem(no, name, auth, album) {
    var html = '<div class="list-item" data-no="' + (no - 1) + '">' +
    '    <span class="list-num">' + no + '</span>' +
    '    <span class="list-mobile-menu"></span>' +
    '    <span class="music-album"><i class="fa fa-search fa-fw"></i>' + album + '</span>' +
    '    <span class="auth-name"><i class="fa fa-search fa-fw"></i>' + auth + '</span>' +
    '    <span class="music-name">' + name + '</span>' +
    '</div>'; 
    rem.mainList.append(html);
};

// 加载列表中的提示条
// 参数：类型（more、nomore、loading、nodata、clear）
function addListbar(types) {
    var html;
    switch(types) {
        case "more":    // 还可以加载更多
            html = '<div class="list-item text-center list-loadmore list-clickable" title="点击加载更多数据" id="list-foot">点击加载更多...</div>';
        break;
        
        case "nomore":  // 数据加载完了
            html = '<div class="list-item text-center" id="list-foot">全都加载完了</div>';
        break;
        
        case "loading": // 加载中
            html = '<div class="list-item text-center" id="list-foot">播放列表加载中...</div>';
        break;
        
        case "nodata":  // 列表中没有内容
            html = '<div class="list-item text-center" id="list-foot">可能是个假列表，什么也没有</div>';
        break;
        
        case "clear":   // 清空列表
            html = '<div class="list-item text-center list-clickable" id="list-foot" onclick="clearDislist();">清空列表</div>';
        break;
    };
    rem.mainList.append(html);
};

// 将时间格式化为 00:00 的格式
// 参数：原始时间
function formatTime(time){    
	var hour,minute,second;
	hour = String(parseInt(time/3600,10));
	if(hour.length == 1) hour='0' + hour;
	
	minute=String(parseInt((time%3600)/60,10));
	if(minute.length == 1) minute='0'+minute;
	
	second=String(parseInt(time%60,10));
	if(second.length == 1) second='0'+second;
	
	if(hour > 0) {
	    return hour + ":" + minute + ":" + second;
	} else {
	    return minute + ":" + second;
	};
};

// url编码
// 输入参数：待编码的字符串
function urlEncode(String) {
    return encodeURIComponent(String).replace(/'/g,"%27").replace(/"/g,"%22");	
};

// 在 ajax 获取了音乐的信息后再进行更新
// 参数：要进行更新的音乐
function updateMinfo(music) {
    // 不含有 id 的歌曲无法更新
    if(!music.id) return false;
    
    // 循环查找播放列表并更新信息
    for(var i=0; i<musicList.length; i++) {
        for(var j=0; j<musicList[i].item.length; j++) {
            // ID 对上了，那就更新信息
            if(musicList[i].item[j].id == music.id && musicList[i].item[j].source == music.source) {
                musicList[i].item[j] == music;  // 更新音乐信息
                j = musicList[i].item.length;   // 一个列表中只找一首，找到了就跳出
            };
        };
    };
};

// 刷新当前显示的列表，如果有正在播放则添加样式
function refreshList() {
    // 还没播放过，不用对比了
    if(rem.playlist === undefined) return true;
    
    $(".list-playing").removeClass("list-playing");        // 移除其它的正在播放
    
    if(rem.paused !== true) {   // 没有暂停
        for(var i=0; i<musicList[rem.dislist].item.length; i++) {
            // 与正在播放的歌曲 id 相同
            if((musicList[rem.dislist].item[i].id !== undefined) && 
              (musicList[rem.dislist].item[i].id == musicList[1].item[rem.playid].id) && 
              (musicList[rem.dislist].item[i].source == musicList[1].item[rem.playid].source)) {
                $(".list-item[data-no='" + i + "']").addClass("list-playing");  // 添加正在播放样式
                return true;    // 一般列表中只有一首，找到了赶紧跳出
            };
        };
    };
    
};
// 添加一个歌单
// 参数：编号、歌单名字、歌单封面
function addSheet(no, name, cover) {
    if(!cover) cover = "images/player_cover.svg";
    if(!name) name = "读取中...";
    
    var html = '<div class="sheet-item" data-no="' + no + '">' +
    '    <div class="music_co"><img class="sheet-cover" src="' +cover+ '"></div>' +
    '    <div class="music_ti"><p class="sheet-name">' +name+ '</p></div>' +
    '</div>'; 
    rem.sheetList.append(html);
};
// 清空歌单显示
function clearSheet() {
    rem.sheetList.html('');
};

// 歌单列表底部登陆条
// sheetBar函数合并在insertCustomDivAfteruser()函数里面
/*function sheetBar() {
    var barHtml;
    if(playerReaddata('uid')) {
        barHtml = '<span class="btn login-btn login-refresh"><i class="fa fa-refresh fa-fw"></i>刷新</span><span class="btn login-btn login-out"><i class="fa fa-sign-out fa-fw"></i>取消</span> 已同步 <span class="username"> ' + rem.uname + ' </span> 用户的歌单 ';
    } else {
        barHtml = '<span class="btn login-btn login-in"><i class="fa fa-user fa-fw"></i>同步</span>&nbsp;加载你的网易云歌单';
    };
    barHtml = '<span id="sheet-bar"><div class="clear-fix"></div>' +
    '<div id="user-login" class="sheet-title-bar">' + barHtml + 
    '</div></span>'; 
    rem.sheetList.append(barHtml);
};*/

// 选择要显示哪个数据区
// 参数：要显示的数据区（list、sheet、player）
function dataBox(choose) {
    $('.btn-box .active').removeClass('active');
    switch(choose) {
        case "list":    // 显示播放列表
            if($(".btn[data-action='player']").css('display') !== 'none') {
                $("#player").hide();
            } else if ($("#player").css('display') == 'none') {
                $("#player").fadeIn();
            };
            $("#main-list").fadeIn();
            $("#sheet").fadeOut();
            if(rem.dislist == 1 || rem.dislist == rem.playlist) {  // 正在播放
                $(".btn[data-action='playing']").addClass('active');
            } else if(rem.dislist == 0) {  // 搜索
                $(".btn[data-action='search']").addClass('active');
            };
        break;
        
        case "sheet":   // 显示歌单
            if($(".btn[data-action='player']").css('display') !== 'none') {
                $("#player").hide();
            } else if ($("#player").css('display') == 'none') {
                $("#player").fadeIn();
            };
            $("#sheet").fadeIn();
            $("#main-list").fadeOut();
            $(".btn[data-action='sheet']").addClass('active');
        break;
        
        case "player":  // 显示播放器
            $("#player").fadeIn();
            $("#sheet").fadeOut();
            $("#main-list").fadeOut();
            $(".btn[data-action='player']").addClass('active');
        break;
    };
};

// 将当前歌曲加入播放历史
// 参数：要添加的音乐
function addHis(music) {
    if(rem.playlist == 2) return true;  // 在播放“播放记录”列表则不作改变
    
    if(musicList[2].item.length > 300) musicList[2].item.length = 299; // 限定播放历史最多是 300 首
    
    if(music.id !== undefined && music.id !== '') {
        // 检查历史数据中是否有这首歌，如果有则提至前面
        for(var i=0; i<musicList[2].item.length; i++) {
            if(musicList[2].item[i].id == music.id && musicList[2].item[i].source == music.source) {
                musicList[2].item.splice(i, 1); // 先删除相同的
                i = musicList[2].item.length;   // 找到了，跳出循环
            };
        };
    };
    
    // 再放到第一位
    musicList[2].item.unshift(music);
    
    playerSavedata('his', musicList[2].item);  // 保存播放历史列表
};

// 初始化播放列表
function initList() {
    defaultnum = musicList.length;
    // 登陆过，那就读取出用户的歌单，并追加到系统歌单的后面
    if(playerReaddata('uid')) {
        rem.uid = playerReaddata('uid');
        rem.uidsource = playerReaddata('uidsource');
        rem.uname = playerReaddata('uname');
        // musicList.push(playerReaddata('ulist'));
        var tmp_ulist = playerReaddata('ulist');    // 读取本地记录的用户歌单
        
        if(tmp_ulist) musicList.push.apply(musicList, tmp_ulist);   // 追加到系统歌单的后面
    };
    
    // 显示所有的歌单
    for(var i=1; i<musicList.length; i++) {
        
        if(i == 1) {    // 正在播放列表
            // 读取正在播放列表
            var tmp_item = null;
            if (playerReaddata('playing')){
                if (typeof playerReaddata('playing') == 'string') {
                    var tmp_item = JSON.parse(playerReaddata('playing')).item;
                } else {
                    var tmp_item = playerReaddata('playing');
                };
            };

            if(tmp_item) {  // 读取到了正在播放列表
                musicList[1].item = tmp_item;
                mkPlayer.defaultlist = 1;   // 默认显示正在播放列表
            };
            
        } else if(i == 2) { // 历史记录列表
            // 读取历史记录
            var tmp_item = playerReaddata('his');
            if(tmp_item) {
                musicList[2].item = tmp_item;
            };
            
         // 列表不是用户列表，并且信息为空，需要ajax读取列表
        }else if(!musicList[i].creatorID && (musicList[i].item == undefined || (i>2 && musicList[i].item.length == 0))) {   
            musicList[i].item = [];
            if(musicList[i].id) {   // 列表ID已定义
                // ajax获取列表信息
                ajaxPlayList(musicList[i].source, musicList[i].id, musicList[i].name, musicList[i].cover, i);
            } else {    // 列表 ID 未定义
                if(!musicList[i].name) musicList[i].name = '未命名';
            };
        };
        
        // 在前端显示出来
        addSheet(i, musicList[i].name, musicList[i].cover);
    };
    
    // 登陆了，但歌单又没有，说明是在刷新歌单
    if(playerReaddata('uid') && !tmp_ulist) {
        ajaxUserList(rem.uid);
        return true;
    };

    // 插入自定义内容
    insertCustomDivAfterdef();
    insertCustomDivAfteruser();

    // 首页显示默认列表
    if(mkPlayer.defaultlist >= musicList.length) mkPlayer.defaultlist = 1;  // 超出范围，显示正在播放列表
    
    //if(musicList[mkPlayer.defaultlist].isloading !== true)  loadList(mkPlayer.defaultlist);
    if(musicList[mkPlayer.defaultlist].isloading !== true)  loadList(mkPlayer.defaultlist, 'init');
    // 显示最后一项登陆条
    //sheetBar(); 由insertCustomDivAfteruser();代替
};

// 清空用户的同步列表
function clearUserlist() {
    if(!rem.uid) return false;
    
    // 查找用户歌单起点
    for(var i=1; i<musicList.length; i++) {
        if(musicList[i].creatorID !== undefined && musicList[i].creatorID == rem.uid) break;    // 找到了就退出
    };
    
    // 删除记忆数组
    musicList.splice(i, musicList.length - i); // 先删除相同的
    musicList.length = i;
    
    // 刷新列表显示
    clearSheet();
    initList();
};

// 清空当前显示的列表
function clearDislist() {
    musicList[rem.dislist].item.length = 0;  // 清空内容
    if(rem.dislist == 1) {  // 正在播放列表
        playerSavedata('playing', '');  // 清空本地记录
        $(".sheet-item[data-no='1'] .sheet-cover").attr('src', 'images/player_cover.svg');    // 恢复正在播放的封面
    } else if(rem.dislist == 2) {   // 播放记录
        playerSavedata('his', '');  // 清空本地记录
    };
    layer.msg('列表已被清空');
    dataBox("sheet");    // 在主界面显示出音乐专辑
};

// 刷新播放列表，为正在播放的项添加正在播放中的标识
function refreshSheet() {
    // 调试信息输出
    if(mkPlayer.debug) {
        console.log("开始播放列表 " + musicList[rem.playlist].name + " 中的歌曲");
    };
    
    $(".sheet-playing").removeClass("sheet-playing");        // 移除其它的正在播放
    
    $(".sheet-item[data-no='" + rem.playlist + "']").addClass("sheet-playing"); // 添加样式
};

// 播放器本地存储信息
// 参数：键值、数据
function playerSavedata(key, data) {
    key = 'mkPlayer2_' + key;    // 添加前缀，防止串用
    data = JSON.stringify(data);
    // 存储，IE6~7 不支持HTML5本地存储
    if (window.localStorage) {
        localStorage.setItem(key, data);	
    };
};

// 播放器读取本地存储信息
// 参数：键值
// 返回：数据
function playerReaddata(key) {
    if(!window.localStorage) return '';
    key = 'mkPlayer2_' + key;
    return JSON.parse(localStorage.getItem(key));
};
// 新增一个标志位，用于判断搜索窗口是否已经打开
let isSearchBoxOpen = false;

// 展现搜索弹窗
function searchBox() {
    if (isSearchBoxOpen) {
        return; // 如果窗口已经打开，直接返回，不做任何操作
    }
    isSearchBoxOpen = true; // 设置标志位为已打开

var tmpHtml = '<form onSubmit="return searchSubmit()"><div id="search-area">' + 
'    <div class="search-group">' + 
'        <input type="text" name="wd" id="search-wd" placeholder="" autofocus required>' + 
'        <button class="search-submit" type="submit">搜索</button>' + 
'    </div>' + 
'</div></form>';
    layer.open({
        type: 1,
        title: '歌曲搜索', // 不显示标题
        shade: 0.5,    // 遮罩颜色深度
        shadeClose: true,
        content: tmpHtml,
        cancel: function(){
            isSearchBoxOpen = false; // 窗口关闭时，设置标志位为未打开
        },
        end: function() {
            isSearchBoxOpen = false; // 窗口关闭时，设置标志位为未打开
        }
    });
    
    // 恢复上一次的输入
    $("#search-wd").focus().val(rem.wd);
    $("#music-source input[name='source'][value='" + rem.source + "']").prop("checked", "checked");
}