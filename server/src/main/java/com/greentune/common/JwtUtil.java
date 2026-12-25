package com.greentune.common;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Component
public class JwtUtil {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(JwtUtil.class);

    private final SecretKey key;
    private final long expireMillis;

    public JwtUtil(@Value("${gt.jwt.secret}") String secret,
                   @Value("${gt.jwt.expire-hours:168}") long expireHours) {
        byte[] keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        this.key = Keys.hmacShaKeyFor(keyBytes);
        this.expireMillis = expireHours * 3600_000L;
        if (secret.contains("greentune-dev-secret") || keyBytes.length < 48) {
            log.warn("[安全告警] JWT 正在使用开发默认/弱密钥（{} 字节）。公网部署前必须在服务器/Sealos 配置环境变量 GT_JWT_SECRET（>=48 字节随机串），否则令牌可被伪造！",
                    keyBytes.length);
        }
    }

    /** sub=用户id, claim role=user|admin */
    public String generate(Long id, String role) {
        return Jwts.builder()
                .subject(String.valueOf(id))
                .claim("role", role)
                .expiration(new Date(System.currentTimeMillis() + expireMillis))
                .signWith(key)
                .compact();
    }

    /** 解析失败返回 null */
    public Claims parse(String token) {
        try {
            return Jwts.parser().verifyWith(key).build()
                    .parseSignedClaims(token).getPayload();
        } catch (Exception e) {
            return null;
        }
    }
}
