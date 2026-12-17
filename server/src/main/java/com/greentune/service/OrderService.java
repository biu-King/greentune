package com.greentune.service;

import com.greentune.common.BizException;
import com.greentune.common.CurrentUser;
import com.greentune.entity.Order;
import com.greentune.entity.User;
import com.greentune.mapper.OrderMapper;
import com.greentune.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 订单：vip（25 元/月）与 album 数字专辑（30 元）。
 * pay 为模拟支付，成功后 vip 订单直接为当前用户开通/续期 30 天会员。
 */
@Service
@RequiredArgsConstructor
public class OrderService {

    private static final Set<String> PRODUCT_TYPES = Set.of("vip", "album");
    private static final BigDecimal VIP_AMOUNT = new BigDecimal("25.00");
    private static final BigDecimal ALBUM_AMOUNT = new BigDecimal("30.00");

    private final OrderMapper orderMapper;
    private final UserMapper userMapper;

    public Map<String, Object> create(Map<String, Object> body) {
        String productType = body.get("productType") == null
                ? null : String.valueOf(body.get("productType"));
        if (productType == null || !PRODUCT_TYPES.contains(productType)) {
            throw new BizException(400, "不支持的商品类型: " + productType);
        }
        Long productId = body.get("productId") == null ? null
                : Long.valueOf(String.valueOf(body.get("productId")));
        if ("album".equals(productType) && productId == null) {
            throw new BizException(400, "购买专辑必须传 productId");
        }
        Order o = new Order();
        o.setUserId(CurrentUser.id());
        o.setProductType(productType);
        o.setProductId(productId);
        o.setAmount("vip".equals(productType) ? VIP_AMOUNT : ALBUM_AMOUNT);
        o.setPayStatus(0);
        o.setTradeNo("GT" + LocalDateTime.now().toString().replaceAll("[^0-9]", "").substring(0, 14)
                + ThreadLocalRandom.current().nextInt(100000, 1000000));
        orderMapper.insert(o);
        return toMap(o);
    }

    @Transactional
    public Map<String, Object> pay(Long id) {
        Order o = orderMapper.selectById(id);
        if (o == null || !o.getUserId().equals(CurrentUser.id())) {
            throw new BizException(404, "订单不存在");
        }
        if (o.getPayStatus() != null && o.getPayStatus() == 1) {
            return toMap(o);
        }
        // 模拟支付网关回调：直接成功
        o.setPayStatus(1);
        o.setPayTime(LocalDateTime.now());
        orderMapper.updateById(o);

        if ("vip".equals(o.getProductType())) {
            User u = userMapper.selectById(o.getUserId());
            if (u != null) {
                LocalDateTime base = u.getVipExpireTime() != null
                        && u.getVipExpireTime().isAfter(LocalDateTime.now())
                        ? u.getVipExpireTime() : LocalDateTime.now();
                u.setVipType("vip");
                u.setVipExpireTime(base.plusDays(30));
                userMapper.updateById(u);
            }
        }
        return toMap(o);
    }

    /** VIP 权益矩阵（静态展示数据） */
    public List<Map<String, Object>> benefits() {
        return List.of(
                benefit("无损音质", "标准/极高/无损 FLAC 全档位畅听", true, false),
                benefit("付费下载", "支持离线下载无损版本", true, false),
                benefit("会员曲库", "VIP 专享歌曲与歌单", true, false),
                benefit("高清 MV", "1080P MV 播放", true, false),
                benefit("免广告", "全站去除推广位", true, false),
                benefit("数字专辑", "新专辑 9 折购买", true, false),
                benefit("在线试听", "全部歌曲标准音质试听", true, true),
                benefit("创建歌单", "无限歌单收藏", true, true));
    }

    private static Map<String, Object> benefit(String name, String desc, boolean vip, boolean free) {
        Map<String, Object> m = new HashMap<>();
        m.put("name", name);
        m.put("description", desc);
        m.put("free", free);
        m.put("vip", vip);
        return m;
    }

    private static Map<String, Object> toMap(Order o) {
        Map<String, Object> m = new HashMap<>();
        m.put("id", o.getId());
        m.put("product_type", o.getProductType());
        m.put("product_id", o.getProductId());
        m.put("amount", o.getAmount());
        m.put("pay_status", o.getPayStatus());
        m.put("pay_time", o.getPayTime());
        m.put("trade_no", o.getTradeNo());
        m.put("create_time", o.getCreateTime());
        return m;
    }
}
