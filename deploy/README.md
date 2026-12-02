# 主站静态发布

推送到 main 后，Actions 构建并检查静态页面，发布带有提交 SHA 的 Release，然后使用 SSH 通知腾讯云。管理端预先安装脚本，站点进程只提供静态文件。

## 部署身份

仓库 Secret `PORTFOLIO_DEPLOY_KEY` 存放本站独立的部署私钥。仓库变量 `PORTFOLIO_DEPLOY_HOST` 是 SSH 主机地址，`PORTFOLIO_KNOWN_HOSTS` 固定通过管理连接核实的 SSH 主机公钥。部署账号为 portfolio-deploy。其公钥在管理员控制的 authorized_keys 中必须带有以下选项：

```text
restrict,command="/opt/ankkaya-portfolio/deploy/update.sh"
```

脚本由 root 持有，部署账号只可写 /var/www/ankkaya-portfolio 下的版本和链接。每次执行只接受 main 当前的完整提交 SHA，下载公开 Release 并核对 SHA-256，随后原子切换 current，再通过本机 HTTPS 验证 release.txt 与 /universe/。失败会恢复先前版本。安装或更新脚本需管理员通过已认证连接操作。

## 现网站点

ankkaya.top 现有 HTTPS server 的 root 指向 /var/www/ankkaya-portfolio/current。首次接入时 current 先指向旧站 /var/www/utils-web。保留原有证书、独立 APK location 和其他域名的配置。

## 验证与回滚

在 Actions 中查看 build、publish、deploy 三个作业。核对 https://ankkaya.top/release.txt 与 main 提交 SHA。部署失败后可以重跑失败作业，脚本会拒绝已经被新提交取代的版本。常规回滚可向 main 提交 revert。首次接入需恢复旧站时，将 HTTPS server 的 root 改回 /var/www/utils-web，运行 nginx -t，通过后 reload Nginx。
