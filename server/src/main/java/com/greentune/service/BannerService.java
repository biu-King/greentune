package com.greentune.service;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.greentune.entity.Banner;
import com.greentune.mapper.BannerMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class BannerService {

    private final BannerMapper bannerMapper;

    /** 生效中的轮播（status=1 且在投放时间窗内），按 sort 升序 */
    public List<Banner> listActive() {
        LocalDateTime now = LocalDateTime.now();
        return bannerMapper.selectList(Wrappers.<Banner>lambdaQuery()
                .eq(Banner::getStatus, 1)
                .and(x -> x.isNull(Banner::getStartTime).or().le(Banner::getStartTime, now))
                .and(x -> x.isNull(Banner::getEndTime).or().ge(Banner::getEndTime, now))
                .orderByAsc(Banner::getSort).orderByAsc(Banner::getId));
    }
}
