/* 门店装修接单决策引擎 · 免费版 · 纯计算, 无DOM依赖
   可被: 网页工具 / 智能体技能 / MCP服务 复用

   ★★★ 数据保护设计（重要，改动前请先读这段）★★★
   本文件是免费版引擎, 遵循"零可反推"原则:
     1. 不含任何品牌名 —— 品牌名单本身即资产(等于告诉市场我们服务哪些大牌)
     2. 不含任何品牌级结算数值
     3. 公开的品类口径值, 经设计后与任何单一品牌的真实值都不相等,
        攻击者无法由品类值反推品牌值
   品牌识别由调用方(AI)完成: AI 知道两轮电动车品牌属于「电动车」、连锁快餐属于「快餐」,
   调用时传入 cat 参数即可。引擎只负责按品类取保守口径并计算。
   绝不要在本文件加入品牌字典或品牌数值 —— 那是内部资产。

   ★ 口径说明:
     本引擎只按业态类别给保守口径, 零品牌数据, 不输出任何品牌级数值。
     同品类不同品牌的实际结算差异很大, 业态级口径只适合快速筛掉明显不能接的单。
     要更贴近某个品牌或某家公司的实际规律, 需由对方提供单子另做专属基准,
     本引擎不承诺任何未上线的产品或服务。 */

var P={
  quoteRatio:90,        // 成本占合同价的风险线
  unknownShrink:22,     // 品类缺失时的兜底
  version:'free-1.2.1'
};

/* 品类级保守口径（整数化, 已确保与任何单一品牌的真实值都不相等）。
   口径: 该品类下各品牌 P75 的中位, 取整到 5 的倍数, 必要时偏移 1。
   数据: 31 个连锁品牌 1685 个项目, 完结可建模 911 个, 20 个城市。
   ⚠ 这张表是保守的业态参考档, 不是任何品牌的真实值。不对外承诺精确一致度。 */
var CAT={
  '电动车':10,
  '中式餐饮':1,
  '快餐':10,
  '咖啡':1,
  '茶饮':5,
  '生鲜零售':0,
  '休闲食品':5,
  '生活零售':0,
  '饮料':1,
  '运动服饰':15,
  '健身':20,
  '地产':10,
  '房产中介':20
};

/* 品类别名归一: 让调用方传入的品类表述都能落到上表的规范键上。
   这里只做表述层面的通用归一, 不含任何品牌名。 */
var CAT_ALIAS={
  '电摩':'电动车','两轮电动车':'电动车','电动车店':'电动车','两轮电动车':'电动车','新能源车':'电动车',
  '火锅':'中式餐饮','面馆':'中式餐饮','中餐连锁':'中式餐饮','快餐连锁':'快餐',
  '汉堡':'快餐','炸鸡':'快餐','西式快餐':'快餐','西式快餐':'快餐','自助餐':'快餐','团餐':'中式餐饮',
  '现磨咖啡':'咖啡','咖啡连锁':'咖啡','咖啡茶饮':'咖啡',
  '奶茶':'茶饮','新式茶饮':'茶饮','新式茶饮':'茶饮',
  '社区生鲜':'生鲜零售','生鲜超市':'生鲜零售','生鲜超市':'生鲜零售','社区生鲜':'生鲜零售','便利':'生鲜零售',
  '量贩零食':'休闲食品','零食店':'休闲食品','量贩零食':'休闲食品',
  '日化店':'生活零售','美妆店':'生活零售','精品零售':'生活零售',
  '软饮':'饮料','包装饮料':'饮料','凉茶':'饮料','汽水':'饮料','气泡水':'饮料','电解质水':'饮料',
  '运动鞋服':'运动服饰','运动鞋':'运动服饰','服装店':'运动服饰','鞋服':'运动服饰',
  '健身房':'健身','健身会所':'健身','健身房':'健身','运动健身':'健身',
  '售楼处':'地产','置业公司':'地产','房地产':'地产',
  '房产经纪':'房产中介','二手房':'房产中介','中介':'房产中介'
};

function fmt(n){return Math.round(n).toLocaleString('zh-CN');}

/* 品类归一: 传入 cat, 尝试落到规范键。找不到返回空。 */
function normCat(raw){
  if(!raw) return '';
  var q=String(raw).trim();
  if(CAT[q]!==undefined) return q;
  if(CAT_ALIAS[q]!==undefined) return CAT_ALIAS[q];
  for(var k in CAT_ALIAS){ if(q.indexOf(k)>=0) return CAT_ALIAS[k]; }
  for(var k2 in CAT){ if(q.indexOf(k2)>=0) return k2; }
  return '';
}

/* 取结算调整比例(正数=结算比合同少)。免费版只有品类级保守口径。
   noValue=true 时不返回任何数值, 用于"被追问品牌结算时"的拒答场景:
   此时只确认口径存在, 不报百分比, 避免用户把品类值当成品牌值。 */
function shrinkOf(cat, noValue){
  var c=normCat(cat);
  if(c&&CAT[c]!==undefined){
    if(noValue) return {v:null,src:'cat',cat:c,label:'按「'+c+'」这一类的保守口径'};
    return {v:CAT[c],src:'cat',cat:c,label:'按「'+c+'」这一类的保守口径'};
  }
  return {v:P.unknownShrink,src:'unknown',cat:'',label:'没有可比的数据, 用最保守的估计'};
}

/* 报价阶段判断
   输入: {brand, cat, contract, cost, margin}
   brand 仅用于回显, 不参与任何计算, 也不做匹配。 */
function calcQuote(input){
  var noValue=!!input.noValue;
  var sh=shrinkOf(input.cat, noValue), shrink=sh.v;
  if(noValue){
    /* 拒答模式: 只确认口径存在, 不做任何数值测算, 不报任何百分比
       (此模式下不需要合同价与成本, 用户可能只是在问品牌规律) */
    return {
      level:'info', title:'需要品牌更准确的实际规律',
      desc: sh.src==='cat'
        ? ('这类门店有可用的业态级保守口径。需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。')
        : ('这个品类暂时没有可用的业态参考数据。告诉我这个品牌属于哪一类，我可以给业态级的参考区间；需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。'),
      brandEcho:input.brand||'', categoryUsed:sh.cat,
      reserveLabel:sh.label, reserveSource:sh.src,
      catMissing:!sh.cat,
      noValue:true, tier:'free',
      disclaimer:'业态级口径不等于品牌级基准, 两者数值不同。'
    };
  }
  /* 追问模式: 报价评估四项输入缺一不可, 引擎不代填任何默认值。
     目标毛利率尤其如此 —— 10% 只是行业习惯值, 不是用户的目标,
     静默代填会按错误目标给结论。业态类别除外: 缺失走保守兜底并由 catMissing 提示。 */
  var contract=input.contract, cost=input.cost;
  var missing=[];
  if(!contract) missing.push('合同金额');
  if(!cost) missing.push('预计总成本');
  if(input.margin===undefined||input.margin===null||input.margin==='') missing.push('目标毛利率');
  if(missing.length){
    return {
      level:'info', title:'先补全信息再评估',
      desc:'还差：'+missing.join('、')+'。目标毛利率按你自己定的目标来，不按任何默认值算。补齐后马上出结论。',
      needInput:missing, catMissing:!sh.cat,
      reserveSource:sh.src, tier:'free',
      disclaimer:'缺项时引擎不代填默认值, 避免按错误的目标给结论。'
    };
  }
  var margin=Number(input.margin)/100;
  var expectRecv=contract*(1-shrink/100);
  var estProfit=expectRecv-cost;
  var costCap=expectRecv*(1-margin);
  var costRoom=costCap-cost;
  var ratio=cost/contract*100;
  var profitPct=expectRecv>0?estProfit/expectRecv*100:0;
  var lv,title,desc;
  if(estProfit<0){
    lv='red';
    title='别接 · 按合同价接这单赚不回来';
    desc='你的成本是 '+fmt(cost)+' 元。'+sh.label+'，这个合同价大概能结清 '+fmt(expectRecv)+' 元——比你的成本还少 '+fmt(-estProfit)+' 元。实测这类单实际亏损率约三成。';
  }else if(costRoom<0){
    lv='amber';
    title='能接 · 但赚不到你要的目标利润';
    desc='按合同价接，预计能赚 '+fmt(estProfit)+' 元（约占结清 '+profitPct.toFixed(0)+'%）。你想赚 '+Math.round(margin*100)+'%，成本得压到 '+fmt(costCap)+' 元以内，现在超出 '+fmt(-costRoom)+' 元。这单未必亏——实测这类单实际亏损率约一成。';
  }else if(ratio>=P.quoteRatio){
    lv='amber';
    title='小心 · 这单亏本的概率是平时的三倍';
    desc='按合同价接，预计能赚 '+fmt(estProfit)+' 元（约占结清 '+profitPct.toFixed(0)+'%），但成本占了合同价的 '+ratio.toFixed(0)+'%。实测这类单实际亏损的比例是平均的三倍。';
  }else if(ratio>=80){
    lv='amber';
    title='可以谈 · 但成本要盯住';
    desc='按合同价接，预计能赚 '+fmt(estProfit)+' 元（约占结清 '+profitPct.toFixed(0)+'%）。你的成本要压在 '+fmt(costCap)+' 元以内才保得住 '+Math.round(margin*100)+'% 的利润，还有 '+fmt(costRoom)+' 元空间。';
  }else{
    lv='green';
    title='可以接 · 这单有赚头';
    desc='按合同价接，预计能赚 '+fmt(estProfit)+' 元（约占结清 '+profitPct.toFixed(0)+'%），成本占合同价 '+ratio.toFixed(0)+'%。成本上限 '+fmt(costCap)+' 元，还有 '+fmt(costRoom)+' 元空间。';
  }
  var tail=(sh.src==='cat')
    ? '（按「'+sh.cat+'」这一类的保守口径估算。同品类不同品牌的实际结算差异可能很大，需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。）'
    : '（没有这个品类的可比数据，用了全行业最保守的估计。告诉我这个品牌属于哪一类，可以算得更准；需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。）';
  return {
    level:lv, title:title, desc:desc+tail,
    brandEcho:input.brand||'', categoryUsed:sh.cat, reserveLabel:sh.label,
    reservePct:shrink, reserveSource:sh.src,
    catMissing:!sh.cat,
    expectRecv:Math.round(expectRecv), estProfit:Math.round(estProfit),
    profitPct:Math.round(profitPct*10)/10,
    costCap:Math.round(costCap), costRoom:Math.round(costRoom),
    costRatio:Math.round(ratio*10)/10,
    kpi:{estProfit:Math.round(estProfit), costRoom:Math.round(costRoom), expectRecv:Math.round(expectRecv)},
    tier:'free',
    disclaimer:'风险提示, 不是判决。结算额要等竣工才定, 报价时只能按这一类门店的规律先估。'
  };
}

/* 付款闸门判断
   输入: {brand, cat, contract, paid, now, rest, prog} */
function calcPay(input){
  var contract=input.contract, paid=input.paid, now=input.now, rest=input.rest, prog=input.prog;
  var noValue=!!input.noValue;
  var sh=shrinkOf(input.cat, noValue), shrink=sh.v/100;
  if(noValue){
    return {
      level:'info', title:'需要品牌更准确的实际规律',
      desc: sh.src==='cat'
        ? ('付款上限按业态级保守口径推算。需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。')
        : ('这个品类暂时没有可用的业态参考数据。告诉我这个品牌属于哪一类，我可以给业态级的参考区间；需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。'),
      brandEcho:input.brand||'', categoryUsed:sh.cat,
      reserveLabel:sh.label, reserveSource:sh.src,
      catMissing:!sh.cat,
      noValue:true, tier:'free',
      disclaimer:'业态级口径不等于品牌级基准, 两者数值不同。'
    };
  }
  /* 追问模式: 付款评估六项输入缺一不可(rest=0 与 prog=0 是合法值, 不算缺)。
     缺 rest 会把 willSpend 算成 NaN, 缺 prog 会把进度差算成 NaN,
     两者都会静默给出错误结论, 所以必须在入口拦住。 */
  var missing=[];
  if(!contract) missing.push('合同金额');
  if(!paid) missing.push('已付金额');
  if(!now) missing.push('本次要付金额');
  if(input.rest===undefined||input.rest===null||input.rest==='') missing.push('除本笔外剩余成本');
  if(input.prog===undefined||input.prog===null||input.prog==='') missing.push('工程进度百分比');
  if(missing.length){
    return {
      level:'info', title:'先补全信息再评估',
      desc:'还差：'+missing.join('、')+'。除本笔外剩余成本填 0 表示后面没有要花的钱了。补齐后马上出结论。',
      needInput:missing, catMissing:!sh.cat,
      reserveSource:sh.src, tier:'free',
      disclaimer:'缺项时引擎不代填默认值, 避免给出错误结论。'
    };
  }
  var expectRecv=contract*(1-shrink);
  var cap=expectRecv*0.85;
  var afterPaid=paid+now;
  var willSpend=paid+now+rest;
  var room=cap-afterPaid;
  var restLeft=Math.max(0,rest);
  var totalGap=willSpend-cap;
  var payRatio=afterPaid/contract*100;
  var progressGap=payRatio-prog;
  var lv,title,desc;
  if(afterPaid>cap){
    lv='red'; title='这笔别付 · 付完就超上限了';
    desc='付完这笔累计已付 '+fmt(afterPaid)+' 元，付款上限 '+fmt(cap)+' 元，已超 '+fmt(afterPaid-cap)+' 元。这笔最多只能付 '+fmt(Math.max(0,cap-paid))+' 元。';
  }else if(totalGap>0&&progressGap>5){
    lv='amber'; title='先别付 · 剩下的钱不够干完';
    desc='全部干完要花 '+fmt(willSpend)+' 元（已付 '+fmt(paid)+' + 本笔 '+fmt(now)+' + 其余 '+fmt(rest)+'），付款上限 '+fmt(cap)+' 元，差 '+fmt(totalGap)+' 元。你只剩 '+fmt(room)+' 元额度，剩下的活还要花 '+fmt(restLeft)+' 元。而且付款已超工程进度 '+progressGap.toFixed(0)+' 个百分点。照这么付下去，活就干不完了。';
  }else if(totalGap>0){
    lv='amber'; title='要谈 · 剩下的钱不够付完';
    desc='全部干完要花 '+fmt(willSpend)+' 元，付款上限 '+fmt(cap)+' 元，差 '+fmt(totalGap)+' 元。注意：你的付款进度 '+payRatio.toFixed(0)+'%，工程做到 '+prog+'%，钱付得并不快——问题不在付得急，而在总成本估高了。';
  }else if(willSpend>expectRecv){
    lv='red'; title='别付 · 照这样花完会超收';
    desc='全部干完要花 '+fmt(willSpend)+' 元，结算大概只有 '+fmt(expectRecv)+' 元，做完这单会亏 '+fmt(willSpend-expectRecv)+' 元。';
  }else if(willSpend>cap){
    lv='amber'; title='小心 · 全部干完会超线';
    desc='这笔付了没问题，但全部干完要花 '+fmt(willSpend)+' 元，超出上限 '+fmt(willSpend-cap)+' 元。付之前先把剩余工序报价谈下来。';
  }else if(progressGap>8){
    lv='amber'; title='注意 · 钱花得比活干得快';
    desc='付完这笔累计付出去 '+payRatio.toFixed(0)+'%，工程才做到 '+prog+'%，付款超前进度 '+progressGap.toFixed(0)+' 个百分点。';
  }else{
    lv='green'; title='可以付 · 节奏正常';
    desc='付完这笔累计 '+fmt(afterPaid)+' 元，还在 '+fmt(cap)+' 元上限内，还有 '+fmt(room)+' 元能付。付款进度 '+payRatio.toFixed(0)+'% 对工程进度 '+prog+'%，基本同步。';
  }
  var tail=(sh.src==='cat')
    ? '（付款上限按「'+sh.cat+'」这一类的保守口径推算。需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。）'
    : '（没有这个品类的可比数据，用了最保守的估计。告诉我这个品牌属于哪一类，可以算得更准；需要品牌更准确的实际规律，建议结合自己做过的历史项目综合判断。）';
  return {
    level:lv, title:title, desc:desc+tail,
    brandEcho:input.brand||'', categoryUsed:sh.cat,
    expectRecv:Math.round(expectRecv), cap:Math.round(cap),
    afterPaid:Math.round(afterPaid), room:Math.round(room),
    willSpend:Math.round(willSpend), totalGap:Math.round(totalGap),
    restLeft:Math.round(restLeft), payRatio:Math.round(payRatio*10)/10,
    progressGap:Math.round(progressGap*10)/10,
    kpi:{afterPaid:Math.round(afterPaid), gap:Math.round(totalGap), progressGap:Math.round(progressGap*10)/10},
    tier:'free',
    disclaimer:'这一关判断的是"照这么付下去这单还能不能干完", 不是判断最终亏不亏。'
  };
}

/* 对外输出转换: 剥离内部字段。
   为什么要剥: reservePct(品类百分比) 只在引擎内部用, 对用户没有价值,
   但如果 AI 把原始 JSON 直接展示, 用户会把它当成"这个品牌的数"。
   AI 需要的结论全在 title / desc / kpi 里, 剥掉不影响判断。
   catMissing 保留: AI 需要它来提醒用户补充品类。 */
function toUser(o){
  if(!o||o.error) return o;
  var out={};
  out.level=o.level; out.title=o.title; out.desc=o.desc;
  out.kpi=o.kpi; out.tier=o.tier; out.disclaimer=o.disclaimer;
  out.catMissing=o.catMissing; out.reserveSource=o.reserveSource;
  if(o.noValue) out.noValue=true;
  ['expectRecv','estProfit','costCap','costRoom','costRatio','profitPct',
   'cap','afterPaid','room','willSpend','totalGap','restLeft','payRatio','progressGap'
  ].forEach(function(k){ if(o[k]!==undefined) out[k]=o[k]; });
  return out;
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={CAT:CAT,CAT_ALIAS:CAT_ALIAS,P:P,normCat:normCat,shrinkOf:shrinkOf,
    calcQuote:calcQuote,calcPay:calcPay,toUser:toUser,fmt:fmt};
}

/* 命令行入口: node scripts/engine.js '{"brand":"某电动车品牌","cat":"电动车","contract":80000,"cost":50000}'
   带 pay 字段即走付款判定, 返回 JSON(已剥离品类百分比)。
   需要完整内部字段时加 raw=1, 仅用于自查, 不要展示给用户。 */
if(typeof require!=='undefined'&&require.main===module){
  var rawArg=process.argv[2]||'{}';
  var input;
  try{ input=JSON.parse(rawArg); }catch(e){
    console.log(JSON.stringify({error:'参数不是合法JSON'})); process.exit(0);
  }
  var out=input.pay?calcPay(input):calcQuote(input);
  console.log(JSON.stringify(input.raw?out:toUser(out)));
}
