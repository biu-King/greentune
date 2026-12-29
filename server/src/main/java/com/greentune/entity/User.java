package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@TableName("t_user")
public class User {
    @TableId(type = IdType.AUTO)
    private Long id;
    private String username;
    private String passwordHash;
    private String email;
    private String phone;
    private String avatar;
    private String nickname;
    private Integer gender;
    private LocalDate birthday;
    private String signature;
    private String settings;   // A2 2026-12-29 JSON 字符串, 仅 theme/skin/bgPreset/playerStyle/spectrum 五键
    private Integer level;
    private String vipType;
    private LocalDateTime vipExpireTime;
    private Integer status;
    private String registerIp;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    @TableLogic
    private Integer deleted;
}
