# 回差 · FlipStrata

**十分钟内接单的比例提高了，为什么还要暂停推广？**

[进入实验室](https://lihuad421.github.io/flipstrata/)　·　[产品决策与试点约定](PRODUCT.md)　·　[统计方法及数据格式](METHODS.md)　·　[MIT](LICENSE)

[![回差，接单率、师傅空等和片区时段的配对比较](preview.svg)](https://lihuad421.github.io/flipstrata/)

A switchback experiment workbench for two-sided service marketplaces. Register a paired schedule, check the actual exposure, compute an exact randomization test, and inspect the supply-side cost before recommending a pilot.

上门维修平台想放宽派单半径。一个师傅可以服务很多用户，给一组用户优先派单也可能挤占另一组的供给。回差把片区和时段放在同一张表上，让一个片区在同一个窗口只执行一套策略。相邻两窗随机决定先 A 后 B 或先 B 后 A。

工作台能生成新排期、读入自己的汇总数据、定位错投和跨区干扰、复算假设检验，并输出人工复核单。不需要登录、模型密钥、分析服务或第三方运行包。

## 先试三次判断

**第一轮，别只看 p 值。** 默认合成演练有 4 个片区、16 个时段对。保留的 10,155 个请求产生了 16 个配对差值。十分钟接单率等权提高 3.82 个百分点，双侧尾数为 2 / 65,536。师傅空等占比却上升 3.07 个百分点，超过 1.50 的门槛。点 M03 第 3 对，能看到原始分子分母与被排除的切片。

**第二轮，换一种汇总。** 选择「总盘与典型时段反向」，进入「效应审查」。按请求合并得到 +1.23 个百分点，按时段对等权得到 −1.67 个百分点。查看规模、需求构成和舍入各自解释了多少。登记口径不能事后切换。

**第三轮，主动找坏数据。** 切到「排期与采集异常」。输入与预期同为 192 行，仍有重复、缺片、错投、计数越界和时间错位。工作台停止推断。另有跨区接单污染、同策略 A/A 和双边改善案例。

所有案例均由代码合成，用来验证决策逻辑和展示局限。没有真实交易、收入或运营业绩。

## 自己开一次实验

1. 打开「排期登记」。设置片区数、相邻时段对数、每窗长度、清洗长度、最低收益和保护条件。用试验前的历史波动预演不同增益下的检出率。
2. 新登记随机生成排期并清空当前内存中的旧结果。下载登记 JSON、执行排期和空白 CSV。将计划交给独立保管者，留存登记时间和版本。
3. 只在受控模拟或得到授权的试验中，按片区 × 时段 × 十分钟聚合填数。保留实际执行策略，勿把计划值冒充实投。请勿输入客户、师傅或地点信息。
4. 从「数据」先载入对应登记，再导入 CSV。检查每窗跨区比和所有异常。到「复核交接」下载决策单和复核包，同伴可在网页或 CLI 重算。

离开页面前请导出。浏览器不自动保存工作。SHA-256 摘要用于检查内容一致性，不能证明登记时间、身份或数据来源。

## 本地运行与复算

安装 Node.js 22 或以上版本。使用静态服务打开页面，浏览器需支持 Web Crypto。

```sh
git clone https://github.com/Lihuad421/flipstrata.git
cd flipstrata
node --test
node serve.js
```

访问 http://127.0.0.1:7486/ 。以下命令在源码目录的另一个终端运行，输出文件必须使用新文件名。

```sh
node cli.js report --case pressure --out study.json
node cli.js verify --input study.json
node cli.js benchmark
```

走完整的自定义流程。`example` 只生成测试记录，原样回导会标出合成来源。接入自有数据时，把模板中的观测列填好，并替换下面的 `sample.csv`。

```sh
node cli.js design --out design.json
node cli.js register --design design.json --out plan.json
node cli.js schedule --plan plan.json --out schedule.csv
node cli.js template --plan plan.json --out blank.csv
node cli.js example --plan plan.json --case mix --out sample.csv
node cli.js analyze --plan plan.json --data sample.csv --out analysis.json
node cli.js verify --input analysis.json
node cli.js memo --plan plan.json --data sample.csv --out review.md
```

## 核心实现

| 模块 | 可复查的设计 |
|---|---|
| [protocol.js](protocol.js) · [intake.js](intake.js) | 每对独立顺序位，固定清洗区，严格校验逐片时间、实投和计数 |
| [exact.js](exact.js) | 将 32 对拆成两个至多 65,536 项的子集和列表，精确计数全部 4,294,967,296 种符号组合，并反演常量效应检验 |
| [analysis.js](analysis.js) | 等权主结果与总体汇总对账，局部损失、最少剔除对数和清洗长度敏感性 |
| [planning.js](planning.js) · [planner.js](planner.js) | Worker 后台运行检出能力模拟，和正式检验分开 |
| [record.js](record.js) · [cli.js](cli.js) | 登记校验、报告重算、人工核实清单及 UTF-8 输出 |

这个工具只覆盖预先固定的成对随机设计。若残留超出清洗区、片区严重串扰或执行顺序被挑选，统计输出不能支撑原定结论。单次合成 A/A 也无法验证整套线上系统。详细适用范围、公式与研究背景见[方法说明](METHODS.md)。

本项目从业务冲突、样例、交互和验证规则出发，借助 AI 独立编写。采用已有统计思想并注明背景，未复用外部产品源码。欢迎用最小合成样本报告异常，附软件版本、登记文件及期望差异。
