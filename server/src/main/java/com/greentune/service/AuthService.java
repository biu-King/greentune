package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.common.BizException;
import com.greentune.common.JwtUtil;
import com.greentune.entity.Admin;
import com.greentune.entity.User;
import com.greentune.mapper.AdminMapper;
import com.greentune.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserMapper userMapper;
    private final AdminMapper adminMapper;
    private final JwtUtil jwtUtil;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    private record Captcha(String question, int answer, long expireAt) {}

    /** 内存验证码，5 分钟有效 */
    private final Map<String, Captcha> captchaStore = new ConcurrentHashMap<>();

    public Map<String, Object> captcha() {
        long now = System.currentTimeMillis();
        captchaStore.entrySet().removeIf(e -> e.getValue().expireAt() < now);
        int a = ThreadLocalRandom.current().nextInt(1, 20);
        int b = ThreadLocalRandom.current().nextInt(1, 20);
        String id = UUID.randomUUID().toString().replace("-", "");
        captchaStore.put(id, new Captcha(a + " + " + b + " = ?", a + b, now + 5 * 60_000L));
        Map<String, Object> data = new HashMap<>();
        data.put("captchaId", id);
        data.put("question", a + " + " + b + " = ?");
        return data;
    }

    /** captchaId 为空则跳过（注册可选校验） */
    private void verifyCaptcha(String captchaId, String code) {
        if (captchaId == null || captchaId.isBlank()) {
            return;
        }
        Captcha c = captchaStore.remove(captchaId);
        if (c == null || c.expireAt() < System.currentTimeMillis()
                || code == null || !String.valueOf(c.answer()).equals(code.trim())) {
            throw new BizException(400, "验证码错误或已过期");
        }
    }

    public Map<String, Object> register(Map<String, Object> body) {
        String username = str(body.get("username"));
        String password = str(body.get("password"));
        String email = str(body.get("email"));
        String nickname = str(body.get("nickname"));
        verifyCaptcha(str(body.get("captchaId")), str(body.get("captchaCode")));
        if (username == null || !username.matches("[A-Za-z0-9_\\u4e00-\\u9fa5]{2,32}")) {
            throw new BizException(400, "用户名需为 2-32 位字母/数字/下划线/中文");
        }
        if (password == null || password.length() < 6) {
            throw new BizException(400, "密码至少 6 位");
        }
        SensitiveWords.check(nickname);
        Long dup = userMapper.selectCount(
                Wrappers.<User>lambdaQuery().eq(User::getUsername, username));
        if (dup != null && dup > 0) {
            throw new BizException(400, "用户名已存在");
        }
        User u = new User();
        u.setUsername(username);
        u.setPasswordHash(encoder.encode(password));
        u.setEmail(email);
        u.setNickname(nickname == null || nickname.isBlank() ? username : nickname);
        u.setGender(0);
        u.setLevel(1);
        u.setVipType("free");
        u.setStatus(1);
        userMapper.insert(u);
        return loginResult(userMapper.selectById(u.getId()));
    }

    public Map<String, Object> login(Map<String, Object> body) {
        String username = str(body.get("username"));
        String password = str(body.get("password"));
        if (username == null || password == null) {
            throw new BizException(400, "用户名和密码不能为空");
        }
        List<User> users = userMapper.selectList(
                Wrappers.<User>lambdaQuery().eq(User::getUsername, username).last("LIMIT 1"));
        User u = users.isEmpty() ? null : users.get(0);
        if (u == null || !encoder.matches(password, u.getPasswordHash())) {
            throw new BizException(400, "用户名或密码错误");
        }
        if (u.getStatus() != null && u.getStatus() == 0) {
            throw new BizException(403, "账号已被封禁");
        }
        return loginResult(u);
    }

    /** 管理端登录（/api/admin/** 需要 role=admin 的 token） */
    public Map<String, Object> adminLogin(Map<String, Object> body) {
        String username = str(body.get("username"));
        String password = str(body.get("password"));
        List<Admin> admins = adminMapper.selectList(
                Wrappers.<Admin>lambdaQuery().eq(Admin::getUsername, username).last("LIMIT 1"));
        Admin a = admins.isEmpty() ? null : admins.get(0);
        if (a == null || !encoder.matches(password == null ? "" : password, a.getPasswordHash())) {
            throw new BizException(400, "管理员账号或密码错误");
        }
        Map<String, Object> data = new HashMap<>();
        data.put("token", jwtUtil.generate(a.getId(), "admin"));
        Map<String, Object> info = new HashMap<>();
        info.put("id", a.getId());
        info.put("username", a.getUsername());
        info.put("role", a.getRole());
        data.put("user", info);
        return data;
    }

    private Map<String, Object> loginResult(User u) {
        u.setPasswordHash(null);
        Map<String, Object> data = new HashMap<>();
        data.put("token", jwtUtil.generate(u.getId(), "user"));
        data.put("user", u);
        return data;
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}
