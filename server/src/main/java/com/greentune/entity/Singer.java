package com.greentune.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@TableName("t_singer")
public class Singer {
    @TableId(type = IdType.AUTO)
    private Long id;
    private String name;
    private String nameEn;
    private String avatar;
    private String banner;
    private Integer gender;
    private String country;
    private String birthPlace;
    private LocalDate birthDate;
    private String activeYears;
    private String genreIds;
    private String intro;
    private String labelCompany;
    private Integer verified;
    private Long fansCount;
    private Integer albumCount;
    private Integer mvCount;
    private Integer status;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    @TableLogic
    private Integer deleted;
}
