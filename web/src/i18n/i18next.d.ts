/**
 * i18next 类型扩展。画布阶段包含大量运行时拼接的 key，由脚本检查两种语言
 * 的 key 集合和占位符，TypeScript 保留通用字符串 key 签名。
 */
import "i18next";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    returnNull: false;
    returnObjects: false;
  }
}
