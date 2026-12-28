package com.greentune.config;

import com.greentune.entity.Admin;
import com.greentune.mapper.AdminMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * AdminPasswordInitializer 单元测试：
 * 1) GT_ADMIN_PASSWORD 为空时跳过且不访问数据库；
 * 2) admin 不存在时创建 super 管理员，入库为 BCrypt 哈希而非明文；
 * 3) admin 已存在时仅更新密码哈希（并补齐空角色），不重复插入。
 */
class AdminPasswordInitializerTest {

    private AdminMapper adminMapper;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    @BeforeEach
    void setUp() {
        adminMapper = mock(AdminMapper.class);
    }

    @Test
    void blankPasswordSkipsWithoutDatabaseAccess() {
        new AdminPasswordInitializer(adminMapper, "   ").provision();

        verifyNoInteractions(adminMapper);
    }

    @Test
    void createsAdminWhenMissingWithBcryptHashAndSuperRole() {
        when(adminMapper.selectList(any())).thenReturn(List.of());
        String rawPassword = "Str0ng-Test-Password_2026";

        new AdminPasswordInitializer(adminMapper, rawPassword).provision();

        ArgumentCaptor<Admin> captor = ArgumentCaptor.forClass(Admin.class);
        verify(adminMapper).insert(captor.capture());
        Admin saved = captor.getValue();
        assertThat(saved.getUsername()).isEqualTo("admin");
        assertThat(saved.getRole()).isEqualTo("super");
        assertThat(saved.getPasswordHash()).isNotEqualTo(rawPassword);
        assertThat(encoder.matches(rawPassword, saved.getPasswordHash())).isTrue();
        verify(adminMapper, never()).updateById(any(Admin.class));
    }

    @Test
    void updatesPasswordHashWhenAdminAlreadyExists() {
        Admin existing = new Admin();
        existing.setId(7L);
        existing.setUsername("admin");
        existing.setRole("super");
        existing.setPasswordHash("$2a$10$oldOldOldOldOldOldOldOldOldOldOldOldOldOldOldOldOldOldOld");
        when(adminMapper.selectOne(any())).thenReturn(existing);
        String rawPassword = "An0ther-Str0ng-Password_2026";

        new AdminPasswordInitializer(adminMapper, rawPassword).provision();

        verify(adminMapper, never()).insert(any(Admin.class));
        ArgumentCaptor<Admin> captor = ArgumentCaptor.forClass(Admin.class);
        verify(adminMapper).updateById(captor.capture());
        Admin updated = captor.getValue();
        assertThat(updated.getId()).isEqualTo(7L);
        assertThat(updated.getUsername()).isEqualTo("admin");
        assertThat(encoder.matches(rawPassword, updated.getPasswordHash())).isTrue();
    }

    @Test
    void backfillsSuperRoleWhenExistingRoleBlank() {
        Admin existing = new Admin();
        existing.setId(1L);
        existing.setUsername("admin");
        existing.setRole("  ");
        existing.setPasswordHash("old-hash");
        when(adminMapper.selectOne(any())).thenReturn(existing);

        new AdminPasswordInitializer(adminMapper, "Yet-An0ther-Str0ng-Pw").provision();

        ArgumentCaptor<Admin> captor = ArgumentCaptor.forClass(Admin.class);
        verify(adminMapper).updateById(captor.capture());
        assertThat(captor.getValue().getRole()).isEqualTo("super");
    }
}
