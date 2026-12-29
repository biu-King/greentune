package com.greentune.common;

import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BizException.class)
    public ResponseEntity<Result<Void>> biz(BizException e) {
        // 业务异常: 保持 body code 语义; HTTP status 仅对鉴权类(401/403)映射, 其余业务错误保持 200
        HttpStatus hs = mapBizStatus(e.getCode());
        return ResponseEntity.status(hs).body(Result.fail(e.getCode(), e.getMessage()));
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, BindException.class,
            HttpMessageNotReadableException.class, IllegalArgumentException.class})
    public ResponseEntity<Result<Void>> badRequest(Exception e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Result.fail(400, "参数不合法: " + e.getMessage()));
    }

    /**
     * 静态资源/接口路径不存在（Spring 6.1 抛 NoResourceFoundException）：
     * 返回真实 HTTP 404（body 仍是 Result.fail(404)），不是服务端故障；不打印整段错误栈。
     */
    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Result<Void>> notFound(NoResourceFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Result.fail(404, "资源不存在"));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Result<Void>> other(Exception e) {
        log.error("unhandled error", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Result.fail(500, "服务器内部错误"));
    }

    /**
     * 业务 code -> HTTP status 映射: 仅鉴权类(401/403)映射真实 HTTP status,
     * 其余业务错误保持 HTTP 200 + body code (不破坏现有业务前端契约)。
     */
    private HttpStatus mapBizStatus(int code) {
        if (code == 401) return HttpStatus.UNAUTHORIZED;
        if (code == 403) return HttpStatus.FORBIDDEN;
        return HttpStatus.OK;
    }
}
