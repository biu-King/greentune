package com.greentune.config;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.entity.Admin;
import com.greentune.mapper.AdminMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 管理员口令启动初始化器（安全热修 20261228）。
 *
 * <p>data.sql 不再内置固定的 admin 口令哈希；管理员口令改为由环境变量
 * {@code GT_ADMIN_PASSWORD} 在每次启动后的 SQL 种子初始化完成后供给：</p>
 * <ul>
 *   <li>变量为空：跳过创建/更新并打印告警，不产生任何 admin 账号改动；</li>
 *   <li>变量非空且 admin 不存在：创建 role=super 的 admin，密码以 BCrypt 存储；</li>
 *   <li>变量非空且 admin 已存在：仅更新密码哈希，角色为空时补齐 super，不改其他字段。</li>
 * </ul>
 *
 * <p>任何日志都不得输出明文口令或 BCrypt 哈希。</p>
 */
@Component
public class AdminPasswordInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminPasswordInitializer.class);

    private static final String ADMIN_USERNAME = "admin";
    private static final String ROLE_SUPER = "super";

    private final AdminMapper adminMapper;
    private final String adminPassword;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    public AdminPasswordInitializer(AdminMapper adminMapper,
                                    @Value("${GT_ADMIN_PASSWORD:}") String adminPassword) {
        this.adminMapper = adminMapper;
        this.adminPassword = adminPassword;
    }

    @Override
    public void run(ApplicationArguments args) {
        provision();
    }

    /**
     * 执行 admin 账号供给。包级可见以便单元测试直接调用，不依赖 Spring 容器与数据库。
     */
    void provision() {
        if (adminPassword == null || adminPassword.isBlank()) {
            log.warn("GT_ADMIN_PASSWORD 未配置或为空，跳过管理员密码初始化；"
                    + "data.sql 已不再内置默认 admin 口令，如需管理员登录请配置 GT_ADMIN_PASSWORD 后重启。");
            return;
        }

        String passwordHash = encoder.encode(adminPassword);
        List<Admin> admins = adminMapper.selectList(
                Wrappers.<Admin>lambdaQuery()
                        .eq(Admin::getUsername, ADMIN_USERNAME)
                        .last("LIMIT 1"));
        Admin admin = admins.isEmpty() ? null : admins.get(0);

        if (admin == null) {
            Admin created = new Admin();
            created.setUsername(ADMIN_USERNAME);
            created.setPasswordHash(passwordHash);
            created.setRole(ROLE_SUPER);
            created.setCreateTime(LocalDateTime.now());
            adminMapper.insert(created);
            log.info("GT_ADMIN_PASSWORD 已配置：管理员账号 admin 不存在，已按环境变量创建（role=super）。");
            return;
        }

        admin.setPasswordHash(passwordHash);
        if (admin.getRole() == null || admin.getRole().isBlank()) {
            admin.setRole(ROLE_SUPER);
        }
        adminMapper.updateById(admin);
        log.info("GT_ADMIN_PASSWORD 已配置：管理员账号 admin 已存在，已按环境变量更新密码哈希。");
    }
}
