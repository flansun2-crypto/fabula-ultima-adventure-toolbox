# -*- coding: utf-8 -*-
"""Build data.js / data.json for the Fabula Ultima adventure toolkit.

Sources:
  - 最终物语 自动角色卡 核心+扩展.xlsx   (classes, class skills, spells, arcana)
  - _extract/heroSkills.json, quirks.json  (extracted from 英雄技能与奇能速查.html)
  - _extract/rulebook.txt                (bestiary pages 326-355, equipment reference)
  - Equipment values below are transcribed from the core rulebook equipment chapter.
"""
from __future__ import annotations

import json
import re
import warnings
from pathlib import Path
from typing import Any

import openpyxl

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parent
BASE = ROOT.parent
XLSX_PATH = BASE / "最终物语 自动角色卡 核心+扩展.xlsx"
EXTRACT_DIR = BASE / "_extract"
RULEBOOK_PATH = EXTRACT_DIR / "rulebook.txt"
HERO_SKILLS_PATH = EXTRACT_DIR / "heroSkills.json"
QUIRKS_PATH = EXTRACT_DIR / "quirks.json"


def txt(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def int_or_zero(value: Any) -> int:
    if value is None:
        return 0
    match = re.search(r"-?\d+", str(value))
    return int(match.group()) if match else 0


# ---------------------------------------------------------------------------
# Classes
# ---------------------------------------------------------------------------
TRAINING_LABELS = ("近战武器", "远程武器", "防具", "盾牌")


def parse_training(free_text: str) -> list[str]:
    result: list[str] = []
    for label in TRAINING_LABELS:
        if label in free_text:
            result.append(label)
    return result


def build_classes(wb: openpyxl.Workbook) -> list[dict[str, Any]]:
    ws = wb["职业表"]
    # Skill descriptions live in their own block (rows 200+) and are keyed by
    # skill name in column A, text in column C.  Looking them up by row
    # position breaks whenever the block order differs from the class rows
    # (that is how the Mutant / Pilot / Esper descriptions got shuffled).
    description_by_name: dict[str, str] = {}
    for desc_row in range(200, ws.max_row + 1):
        desc_name = txt(ws.cell(desc_row, 1).value)
        if desc_name:
            description_by_name[desc_name] = txt(ws.cell(desc_row, 3).value)
    classes: list[dict[str, Any]] = []
    for row in range(2, 30):
        name = txt(ws.cell(row, 1).value)
        if not name:
            continue
        skills = []
        for offset in range(5):
            skill_name = txt(ws.cell(row, 2 + offset).value)
            max_rank = int_or_zero(ws.cell(row, 7 + offset).value)
            description = description_by_name.get(skill_name, "")
            if skill_name:
                skills.append(
                    {
                        "name": skill_name,
                        "max": max_rank,
                        "desc": description,
                    }
                )

        fixed = {
            "hp": int_or_zero(ws.cell(row, 12).value),
            "mp": int_or_zero(ws.cell(row, 13).value),
            "ip": int_or_zero(ws.cell(row, 14).value),
        }
        options = []
        if int_or_zero(ws.cell(row, 15).value):
            options.append(
                {"key": "hp", "value": int_or_zero(ws.cell(row, 15).value), "label": "最大生命 +5"}
            )
        if int_or_zero(ws.cell(row, 16).value):
            options.append(
                {"key": "mp", "value": int_or_zero(ws.cell(row, 16).value), "label": "最大精神 +5"}
            )
        if int_or_zero(ws.cell(row, 17).value):
            options.append(
                {"key": "ip", "value": int_or_zero(ws.cell(row, 17).value), "label": "最大库存 +2"}
            )

        free_text = txt(ws.cell(row, 18).value)
        classes.append(
            {
                "name": name,
                "skills": skills,
                "max_rank_total": sum(s["max"] for s in skills),
                "fixed": fixed,
                "options": options,
                "freeText": free_text,
                "training": parse_training(free_text),
                "ritual": "仪式" in free_text,
                "engineering": "工程" in free_text,
            }
        )
    return classes


# ---------------------------------------------------------------------------
# Spells and arcana
# ---------------------------------------------------------------------------
SPELL_SCHOOLS = [(1, 13, "元素师"), (14, 25, "熵师"), (26, 38, "灵师")]


def build_spells(wb: openpyxl.Workbook) -> list[dict[str, Any]]:
    ws = wb["咒语表"]
    spells = []
    for row in range(1, 39):
        raw_name = txt(ws.cell(row, 1).value)
        if not raw_name:
            continue
        school = next((label for start, end, label in SPELL_SCHOOLS if start <= row <= end), "未知")
        attack = "⚡" in raw_name or "⚡" in txt(ws.cell(row, 5).value)
        clean_name = re.sub(r"[⚡\ufe0f]", "", raw_name).strip()
        description = txt(ws.cell(row, 5).value)
        mp_raw = ws.cell(row, 2).value
        hr_match = re.search(r"高值\s*[+＋]\s*(\d+)", description)
        element = None
        for candidate in ("风", "雷", "土", "火", "冰", "光", "暗", "毒"):
            if candidate + "属性" in description or candidate + "系" in description:
                element = candidate
                break
        spells.append(
            {
                "name": clean_name,
                "attack": attack,
                "school": school,
                "mp": mp_raw if isinstance(mp_raw, (int, float)) else None,
                "mpText": txt(mp_raw),
                "target": txt(ws.cell(row, 3).value),
                "duration": txt(ws.cell(row, 4).value),
                "description": description,
                "element": element,
                "hrBonus": int(hr_match.group(1)) if hr_match else None,
                "source": "核心规则书",
            }
        )
    return spells


def build_arcana(wb: openpyxl.Workbook) -> list[dict[str, Any]]:
    ws = wb["咒语表"]
    arcana = []
    for row in range(50, 69):
        name = txt(ws.cell(row, 1).value)
        if not name:
            continue
        arcana.append(
            {
                "name": name,
                "domains": txt(ws.cell(row, 2).value),
                "merge": txt(ws.cell(row, 3).value),
                "dismiss": txt(ws.cell(row, 4).value),
                "source": "核心规则书",
            }
        )
    return arcana


# ---------------------------------------------------------------------------
# Equipment (hard-coded from the core rulebook tables)
# ---------------------------------------------------------------------------
def weapon(
    name: str,
    category: str,
    cost: int,
    attrs: list[str],
    hr: int,
    *,
    hit: int = 0,
    hands: int = 1,
    range_: str = "近战",
    req: str | None = None,
    exclusive: bool = False,
    traits: str = "",
    buyable: bool = True,
) -> dict[str, Any]:
    return {
        "name": name,
        "kind": "weapon",
        "category": category,
        "cost": cost,
        "req": req,
        "exclusive": exclusive,
        "hands": hands,
        "range": range_,
        "attrs": attrs,
        "hitBonus": hit,
        "hrBonus": hr,
        "damageType": "物理",
        "traits": traits,
        "buyable": buyable,
        "source": "核心规则书",
    }


def armor(
    name: str,
    cost: int,
    pdef_mode: str,
    pdef_bonus: int,
    pdef_fixed: int | None,
    mdef_bonus: int,
    initiative: int,
    *,
    req: str | None = None,
    exclusive: bool = False,
    traits: str = "",
    buyable: bool = True,
) -> dict[str, Any]:
    return {
        "name": name,
        "kind": "armor",
        "cost": cost,
        "req": req,
        "exclusive": exclusive,
        "pdefMode": pdef_mode,
        "pdefBonus": pdef_bonus,
        "pdefFixed": pdef_fixed,
        "mdefBonus": mdef_bonus,
        "init": initiative,
        "traits": traits,
        "buyable": buyable,
        "source": "核心规则书",
    }


def shield(
    name: str,
    cost: int,
    pdef: int,
    mdef: int,
    *,
    req: str | None = None,
    exclusive: bool = False,
    traits: str = "",
) -> dict[str, Any]:
    return {
        "name": name,
        "kind": "shield",
        "cost": cost,
        "req": req,
        "exclusive": exclusive,
        "pdefBonus": pdef,
        "mdefBonus": mdef,
        "init": 0,
        "traits": traits,
        "buyable": True,
        "source": "核心规则书",
    }


def build_equipment() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []

    # --- Weapons ---
    melee = "近战武器"
    ranged = "远程武器"
    items += [
        weapon("法杖", "法杖", 100, ["WLP", "WLP"], 6, hands=2),
        weapon("魔典", "魔典", 100, ["INS", "INS"], 6, hands=2),
        weapon("十字弩", "弓弩", 150, ["DEX", "INS"], 8, hands=2, range_="远程"),
        weapon("短弓", "弓弩", 200, ["DEX", "DEX"], 8, hands=2, range_="远程"),
        weapon("徒手打击", "格斗", 0, ["DEX", "MIG"], 0, traits="自动拥有；无需装备", buyable=False),
        weapon("临时武器(近战)", "临时武器", 0, ["DEX", "MIG"], 2, traits="攻击后损坏", buyable=False),
        weapon("铁指虎", "格斗", 150, ["DEX", "MIG"], 6),
        weapon("钢匕首", "匕首", 150, ["DEX", "INS"], 4, hit=1),
        weapon(
            "手枪", "枪械", 250, ["DEX", "INS"], 8, range_="远程",
            req=ranged, exclusive=True,
        ),
        weapon("链鞭", "链枷", 150, ["DEX", "DEX"], 8, hands=2),
        weapon("铁锤", "重武器", 200, ["MIG", "MIG"], 6),
        weapon(
            "板斧", "重武器", 250, ["MIG", "MIG"], 10,
            req=melee, exclusive=True,
        ),
        weapon(
            "战斧", "重武器", 250, ["MIG", "MIG"], 14, hands=2,
            req=melee, exclusive=True,
        ),
        weapon(
            "轻矛", "长矛", 200, ["DEX", "MIG"], 8,
            req=melee, exclusive=True,
        ),
        weapon(
            "重矛", "长矛", 200, ["DEX", "MIG"], 12, hands=2,
            req=melee, exclusive=True,
        ),
        weapon(
            "青铜剑", "剑", 200, ["DEX", "MIG"], 6, hit=1,
            req=melee, exclusive=True,
        ),
        weapon(
            "巨剑", "剑", 200, ["DEX", "MIG"], 10, hit=1, hands=2,
            req=melee, exclusive=True,
        ),
        weapon(
            "武士刀", "剑", 200, ["DEX", "INS"], 10, hit=1, hands=2,
            req=melee, exclusive=True,
        ),
        weapon(
            "刺剑", "剑", 200, ["DEX", "INS"], 6, hit=1,
            req=melee, exclusive=True,
        ),
        weapon(
            "临时武器(远程)", "临时武器", 0, ["DEX", "MIG"], 2, range_="远程",
            traits="攻击后损坏", buyable=False,
        ),
        weapon("手里剑", "投掷武器", 150, ["DEX", "INS"], 4, range_="远程"),
    ]

    # --- Armor ---
    items += [
        armor("无甲", 0, "dice", 0, None, 0, 0, traits="基础防御", buyable=False),
        armor("丝质衬衫", 100, "dice", 0, None, 2, -1),
        armor("旅行装束", 100, "dice", 1, None, 1, -1),
        armor("战斗束腰外衣", 150, "dice", 1, None, 1, 0),
        armor("贤者长袍", 200, "dice", 1, None, 2, -2),
        armor(
            "锁子甲", 150, "fixed", 0, 10, 0, -2,
            req="防具", exclusive=True,
        ),
        armor(
            "青铜板甲", 200, "fixed", 0, 11, 0, -3,
            req="防具", exclusive=True,
        ),
        armor(
            "符文板甲", 250, "fixed", 0, 11, 1, -3,
            req="防具", exclusive=True,
        ),
        armor(
            "钢铁板甲", 300, "fixed", 0, 12, 0, -4,
            req="防具", exclusive=True,
        ),
    ]

    # --- Shields ---
    items += [
        shield("青铜盾牌", 100, 2, 0),
        shield("符文盾牌", 150, 2, 2, req="盾牌", exclusive=True),
    ]
    return items


# ---------------------------------------------------------------------------
# Rare equipment catalog (rulebook p.281-287 examples) and design traits
# ---------------------------------------------------------------------------
def _mark_rare(item: dict[str, Any], trait: str, fx: dict[str, Any] | None = None) -> dict[str, Any]:
    item["rare"] = True
    item["buyable"] = False
    item["trait"] = trait
    if fx:
        item["fx"] = fx
    return item


def build_rare_equipment() -> list[dict[str, Any]]:
    """Rare armor / shields / accessories printed as examples in the rulebook.

    The printed stat columns already include the trait's numeric bonus (the
    book even notes "已经写在上方了"), so ``fx`` only carries numeric effects
    that are not part of those columns (命中 / 施法 / 饰品加成).
    """
    items: list[dict[str, Any]] = []

    def rare_armor(name, cost, mode, pb, pf, mb, init, trait, text, *,
                   req=None, exclusive=False, fx=None):
        items.append(_mark_rare(
            armor(name, cost, mode, pb, pf, mb, init, req=req,
                  exclusive=exclusive, traits=text, buyable=False),
            trait, fx,
        ))

    def rare_shield(name, cost, pb, mb, trait, text, *,
                    req=None, exclusive=False, fx=None):
        it = shield(name, cost, pb, mb, req=req, exclusive=exclusive, traits=text)
        it["buyable"] = False
        items.append(_mark_rare(it, trait, fx))

    def rare_accessory(name, cost, trait, text, fx=None):
        item = {
            "name": name, "kind": "accessory", "cost": cost, "req": None,
            "exclusive": False, "traits": text, "buyable": False,
            "source": "核心规则书",
        }
        items.append(_mark_rare(item, trait, fx))

    # --- Rare armor (22) ---
    rare_armor("黏液夹克", 600, "dice", 1, None, 1, -1, "反状态", "你免疫中毒状态。")
    rare_armor("狐狸服", 650, "dice", 1, None, 1, 0, "反状态", "你免疫缓慢状态。")
    rare_armor("暗影服", 650, "dice", 1, None, 1, 4, "先攻提高", "你的先攻修正值+4（已经写在上方了）。")
    rare_armor("亡命之徒外套", 750, "dice", 1, None, 1, -1, "自定义特性", "当你使用连续射击技能时（参见神射手职业205页），MP消耗减半。")
    rare_armor("管家制服", 800, "dice", 1, None, 2, -2, "自定义特性", "当你使用IP创造的药水或者魔法球能回复HP时，额外回复5点HP。")
    rare_armor("女仆制服", 800, "dice", 1, None, 2, -2, "自定义特性", "当你使用IP创造的药水或者魔法球能回复MP时，额外回复5点MP。")
    rare_armor("强盗夹克", 900, "dice", 1, None, 1, -1, "自定义特性", "你使用匕首类武器进行命中检定时获得+1加值。")
    rare_armor("水晶板甲", 900, "fixed", 0, 11, 0, -3, "抗性", "你对暗属性伤害具有抗性。", req="防具", exclusive=True)
    rare_armor("女武神之翼", 900, "fixed", 0, 11, 1, -3, "自定义特性", "当你施放飞天打击咒语时（参见元素师职业189页），MP消耗减半。", req="防具", exclusive=True)
    rare_armor("英雄铠甲", 1000, "fixed", 0, 12, 0, -4, "自定义特性", "以你为目标进行攻击或施放攻击性咒语时，命中检定或施法检定大成功不会产生机会。（多目标只要包含你也一样）", req="防具", exclusive=True)
    rare_armor("黑带", 1000, "dice", 0, None, 0, 0, "自定义特性", "你使用格斗类武器时额外造成5点伤害。")
    rare_armor("冥想长袍", 1000, "dice", 1, None, 2, -2, "自定义特性", "无论何时只要你回复MP，你额外回复5点MP。")
    rare_armor("大法师长袍", 1200, "dice", 1, None, 2, -2, "魔法提高", "你的施法检定+1。", fx={"spell": 1})
    rare_armor("自律装甲服", 1250, "fixed", 0, 11, 1, -3, "自定义特性", "你免疫土属性和毒属性伤害，但对电属性伤害具有弱点。", req="防具", exclusive=True)
    rare_armor("金刚铠甲", 1300, "fixed", 0, 12, 0, -4, "破剑者", "你对物理伤害具有抗性。", req="防具", exclusive=True)
    rare_armor("激昂铠甲", 1300, "fixed", 0, 12, 0, -4, "命中提高", "你的命中检定+1。", req="防具", exclusive=True, fx={"hit": 1})
    rare_armor("恶魔铠甲", 1500, "fixed", 0, 12, 0, -4, "自定义特性", "当你被一个生物用近战武器击中时，你对他造成5点火属性伤害。（在敌方攻击结算后再计算该伤害）", req="防具", exclusive=True)
    rare_armor("生化板甲", 1700, "fixed", 0, 11, 0, -3, "免疫", "你免疫毒属性伤害。", req="防具", exclusive=True)
    rare_armor("纯白外衣", 1700, "dice", 1, None, 2, -2, "愈合力强化", "你施放的效果为回复HP的咒语都将额外回复5点HP。")
    rare_armor("奶奶的背心", 2000, "dice", 0, None, 2, -1, "自定义特性", "只要你装备着这件防具，你的WLP骰尺寸提升一阶（最大d12）。")
    rare_armor("纯黑外衣", 2200, "dice", 1, None, 2, -2, "咒语强化", "你施放的咒语额外造成5点伤害。")
    rare_armor("纯红外衣", 2500, "dice", 0, None, 2, -1, "自定义特性", "你装备这件防具时，自动满足所有需要装备奥术类武器的技能释放条件。")

    # --- Rare shields (12) ---
    rare_shield("电之盾", 800, 2, 0, "抗性", "你对电属性伤害拥有抗性。")
    rare_shield("冰之盾", 800, 2, 0, "抗性", "你对冰属性伤害拥有抗性。")
    rare_shield("毒之盾", 800, 2, 0, "抗性", "你对毒属性伤害拥有抗性。")
    rare_shield("火之盾", 800, 2, 0, "抗性", "你对火属性伤害拥有抗性。")
    rare_shield("光之盾", 800, 2, 0, "抗性", "你对光属性伤害拥有抗性。")
    rare_shield("土之盾", 800, 2, 0, "抗性", "你对土属性伤害拥有抗性。")
    rare_shield("暗之盾", 800, 2, 0, "抗性", "你对暗属性伤害拥有抗性。")
    rare_shield("风之盾", 800, 2, 0, "抗性", "你对风属性伤害拥有抗性。")
    rare_shield("恶魔之盾", 950, 2, 2, "自定义特性", "当一个生物对你造成伤害时，如果你处于危机状态，你可以让他进入动摇状态。", req="盾牌", exclusive=True)
    rare_shield("春之盾", 1150, 2, 2, "生命力强化", "无论何时你回复HP都会额外回复5点。", req="盾牌", exclusive=True)
    rare_shield("炽天使之盾", 2050, 2, 2, "自定义特性", "只要你处于危机状态，你免疫所有状态效果。", req="盾牌", exclusive=True)
    rare_shield("金刚盾", 2500, 3, 3, "全能盾", "你的物防和魔防+1（已经写在上方了）。", req="盾牌", exclusive=True)

    # --- Accessories (29) ---
    rare_accessory("探索者腰带", 500, "先攻提高", "你的先攻修正值+4。", fx={"init": 4})
    rare_accessory("优雅手套", 500, "反状态", "你免疫眩晕状态。")
    rare_accessory("粗制手套", 500, "反状态", "你免疫虚弱状态。")
    rare_accessory("丝质手套", 500, "反状态", "你免疫缓慢状态。")
    rare_accessory("保暖手套", 500, "反状态", "你免疫动摇状态。")
    rare_accessory("菜鸟靴", 600, "自定义特性", "当你骰出一个大失败，如果你拥有少于10点XP，你可以立刻获得1点XP。")
    rare_accessory("般若面具", 700, "自定义特性", "你对处于动摇状态的生物造成的伤害无视抗性。")
    rare_accessory("琥珀吊坠", 700, "抗性", "你对土属性伤害拥有抗性。")
    rare_accessory("紫水晶吊坠", 700, "抗性", "你对暗属性伤害拥有抗性。")
    rare_accessory("钻石吊坠", 700, "抗性", "你对光属性伤害拥有抗性。")
    rare_accessory("翡翠吊坠", 700, "抗性", "你对毒属性伤害拥有抗性。")
    rare_accessory("蛋白石吊坠", 700, "抗性", "你对风属性伤害拥有抗性。")
    rare_accessory("红宝石吊坠", 700, "抗性", "你对火属性伤害拥有抗性。")
    rare_accessory("蓝宝石吊坠", 700, "抗性", "你对冰属性伤害拥有抗性。")
    rare_accessory("黄玉吊坠", 700, "抗性", "你对电属性伤害拥有抗性。")
    rare_accessory("术士之戒", 800, "护身符", "你的魔防+1。", fx={"mdef": 1})
    rare_accessory("流浪者之靴", 900, "自定义特性", "当你的团队在旅行时产生一个发现，你可以立刻获得1点物语点。")
    rare_accessory("红缨头盔", 1000, "命中提高", "你的命中检定+1。", fx={"hit": 1})
    rare_accessory("绯红手套", 1000, "自定义特性", "当你的攻击具有多重属性时，你的命中检定+2。")
    rare_accessory("尖顶黄帽", 1000, "护身符", "你的魔防+1。", fx={"mdef": 1})
    rare_accessory("雄狮戒指", 1500, "自定义特性", "你在使用WLP的对抗检定中获得+2加值。")
    rare_accessory("猫头鹰戒指", 1500, "自定义特性", "你在使用INS的对抗检定中获得+2加值。")
    rare_accessory("学生之戒", 1500, "自定义特性", "只要你有至少两个赞赏羁绊，你的物防和魔防+1。")
    rare_accessory("传说之戒", 1500, "自定义特性", "当你骰出大成功时，你可以消耗机会以获得1个物语点。")
    rare_accessory("万能手套", 2000, "完美健康", "你免疫所有状态效果。")
    rare_accessory("洋葱戒指", 2000, "自定义特性", "只要你装备着这个饰品，你每拥有一个不同的职业你就额外提高2点你的HP上限和MP上限。")
    rare_accessory("冰霜之戒", 2500, "自定义特性", "你吸收冰属性伤害，但是对火属性伤害具有弱点。")
    rare_accessory("熔岩之戒", 2500, "自定义特性", "你吸收火属性伤害，但是对冰属性伤害具有弱点。")
    rare_accessory("蛋之戒", 3000, "自定义特性", "当你的HP降至0点，你可以选择使用本饰品以保留1点HP。如果你这么做，戒指就被损毁了。（花费2000z修复）")

    return items


def _trait(tid, name, cost, group, effect, *, param=None, fx=None):
    out = {"id": tid, "name": name, "cost": cost, "group": group, "effect": effect}
    if param:
        out["param"] = param
    if fx:
        out["fx"] = fx
    return out


def build_traits() -> dict[str, list[dict[str, Any]]]:
    """Trait catalogs used by the equipment workshop (rulebook p.269/280/285)."""
    weapon_traits = [
        _trait("anti-status", "反状态", 500, "防御类", "你免疫{p}状态。", param="status"),
        _trait("resist", "抵抗力", 700, "防御类", "你获得对{p}属性伤害的抗性。", param="dmg"),
        _trait("amulet", "护身符", 800, "防御类", "你的魔防+1。", fx={"mdef": 1}),
        _trait("bulwark", "壁垒", 800, "防御类", "你的物防+1。", fx={"pdef": 1}),
        _trait("double-resist", "双重抵抗", 1000, "防御类", "你获得对{p}和{p2}属性伤害的抗性。", param="dmg2"),
        _trait("swordbreaker", "破剑者", 1000, "防御类", "你获得对物理伤害的抗性。"),
        _trait("immunity", "免疫", 1500, "防御类", "你对{p}属性伤害免疫。", param="dmg"),
        _trait("aegis", "全能盾", 2000, "防御类", "你的物防和魔防都+1。", fx={"pdef": 1, "mdef": 1}),
        _trait("perfect-health", "完美健康", 2000, "防御类", "你对所有状态效果免疫。"),
        _trait("arcane", "魔能", 100, "攻击类", "该武器攻击对抗的是魔防，而不是物防。", fx={"defenseType": "mdef"}),
        _trait("hunter", "猎人", 300, "攻击类", "该武器对{p}物种的生物造成5点额外伤害。", param="species"),
        _trait("pierce", "穿刺", 400, "攻击类", "该武器造成的伤害无视抗性。"),
        _trait("double-hunter", "双重猎人", 500, "攻击类", "该武器对属于{p}和{p2}物种的生物造成额外5点伤害。", param="species2"),
        _trait("multi", "多重", 1000, "攻击类", "使用该武器的攻击具有多重 (2)。"),
        _trait("status-hit", "状态", 1500, "攻击类", "每个被武器击中的目标都会受到一种状态效果（{p}）。", param="statusBasic"),
        _trait("status-plus", "状态+", 2000, "攻击类", "每个被武器击中的目标都会受到一种状态效果（{p}）。", param="statusPlus"),
    ]
    armor_traits = [
        _trait("anti-status", "反状态", 500, "防御类", "你免疫{p}状态。", param="status"),
        _trait("resist", "抗性", 700, "防御类", "你获得对{p}属性伤害的抗性。", param="dmg"),
        _trait("double-resist", "双重抗性", 1000, "防御类", "你获得对{p}和{p2}属性伤害的抗性。", param="dmg2"),
        _trait("swordbreaker", "破剑者", 1000, "防御类", "你获得对物理伤害的抗性。"),
        _trait("immunity", "免疫", 1500, "防御类", "你对{p}属性伤害免疫。", param="dmg"),
        _trait("perfect-health", "完美健康", 2000, "防御类", "你对所有状态效果免疫。"),
        _trait("initiative", "先攻提高", 500, "附魔类", "你的先攻获得+4加值。", fx={"init": 4}),
        _trait("accuracy", "命中提高", 1000, "附魔类", "你的命中检定获得+1加值。", fx={"hit": 1}),
        _trait("magic", "魔法提高", 1000, "附魔类", "你的施法检定获得+1加值。", fx={"spell": 1}),
        _trait("vitality", "生命力强化", 1000, "附魔类", "当你恢复HP时，你会额外恢复5点HP。"),
        _trait("healing", "愈合力强化", 1500, "附魔类", "你所施展的具有恢复HP效果的咒语，将额外恢复5点HP。"),
        _trait("spell-power", "咒语强化", 2000, "附魔类", "你施展的咒语会造成额外5点伤害。"),
        _trait("weapon-power", "武具强化", 2000, "附魔类", "你使用{p}武器时，会造成额外5点伤害。", param="weaponType"),
    ]
    accessory_traits = [
        _trait("anti-status", "反状态", 500, "防御类", "你免疫{p}状态。", param="status"),
        _trait("resist", "抗性", 700, "防御类", "你获得对{p}属性伤害的抗性。", param="dmg"),
        _trait("amulet", "护身符", 800, "防御类", "你的魔防+1。", fx={"mdef": 1}),
        _trait("bulwark", "壁垒", 800, "防御类", "你的物防+1。", fx={"pdef": 1}),
        _trait("double-resist", "双重抗性", 1000, "防御类", "你获得对{p}和{p2}属性伤害的抗性。", param="dmg2"),
        _trait("swordbreaker", "破剑者", 1000, "防御类", "你获得对物理伤害的抗性。"),
        _trait("immunity", "免疫", 1500, "防御类", "你对{p}属性伤害免疫。", param="dmg"),
        _trait("aegis", "全能盾", 2000, "防御类", "你的物防和魔防都+1。", fx={"pdef": 1, "mdef": 1}),
        _trait("perfect-health", "完美健康", 2000, "防御类", "你对所有状态效果免疫。"),
        _trait("damage-swap", "伤害转换", 300, "附魔类", "你的武器、咒语、技能所造成的伤害全部转换为{p}伤害。", param="dmgAll"),
        _trait("initiative", "先攻提高", 500, "附魔类", "如果你在一个冲突开始时装备着这个饰品，你的先攻获得+4加值。", fx={"init": 4}),
        _trait("accuracy", "命中提高", 1000, "附魔类", "你的命中检定获得+1加值。", fx={"hit": 1}),
        _trait("magic", "魔法提高", 1000, "附魔类", "你的施法检定获得+1加值。", fx={"spell": 1}),
        _trait("vitality", "生命力强化", 1000, "附魔类", "当你恢复HP时，你会额外恢复5点HP。"),
        _trait("healing", "愈合力强化", 1500, "附魔类", "你所施展的具有恢复HP效果的咒语，将额外恢复5点HP。"),
        _trait("spell-power", "咒语强化", 2000, "附魔类", "你施展的咒语会造成额外5点伤害。"),
        _trait("weapon-power", "武具强化", 2000, "附魔类", "你使用{p}武器时，会造成额外5点伤害。", param="weaponType"),
    ]
    return {"weapon": weapon_traits, "armor": armor_traits, "accessory": accessory_traits}


# ---------------------------------------------------------------------------
# Class resources (符印 / 乐章 / 舞蹈 / 野兽形态 / 念力天赋 / 魔种 / 祈唤 / 美食)
# ---------------------------------------------------------------------------
FOOD_EFFECTS = [
    "目标从眩晕、激怒、中毒、动摇、缓慢、虚弱中选择 1 项状态并解除。",
    "目标被施加眩晕、动摇、缓慢、虚弱中由你选择的一项状态。",
    "目标恢复 30 点（HP 或 MP，由你选择）。等级达到 20 级时提升至 40，达到 40 级时提升至 50。",
    "目标恢复 30 点（HP 或 MP，由你选择）。等级达到 20 级时提升至 40，达到 40 级时提升至 50。",
    "目标受到 20 点（风、电、土、火、冰、毒中由你选择）属性伤害。等级达到 20 级时提升至 30，达到 40 级时提升至 40。",
    "在你的下个回合结束前，目标受到任何来源的伤害时，额外受到 5 点（风、电、土、火、冰、毒中由你选择）属性伤害。",
    "目标在其下个回合行动时不能执行（防御、咒语、技能中由你选择）动作。",
    "目标获得（风、电、土、火、冰、毒中由你选择）伤害抗性，直到其下个回合结束。",
    "目标的（DEX、INS、MIG、WLP 中由你选择）属性骰尺寸提高一级（最高 d12），直到其下个回合结束。",
    "在目标下个回合行动时，其造成的所有伤害类型变为（风、电、土、火、冰、毒中由你选择），且该类型不能再被转换。",
]

INVOCATIONS = [
    ("风之源泉", "风", [
        ("风元素爆发", "元素爆发", 1, "目标受到 20 点风属性伤害。"),
        ("风元素诅咒", "元素诅咒", 2, "直到你下个回合开始前，目标受到任何伤害来源的电属性和火属性伤害时，受到额外 5 点伤害。"),
        ("微风", "其他", 3, "目标恢复 30 点 HP。"),
        ("旋风", "其他", 3, "目标受到 10 点风属性伤害并被施加眩晕状态。"),
    ]),
    ("土之源泉", "土", [
        ("土元素爆发", "元素爆发", 1, "目标受到 20 点土属性伤害。"),
        ("土元素诅咒", "元素诅咒", 2, "直到你下个回合开始前，目标受到任何伤害来源的风属性和冰属性伤害时，受到额外 5 点伤害。"),
        ("生长", "其他", 3, "目标恢复 30 点 HP。"),
        ("流沙", "其他", 3, "目标受到 10 点土属性伤害并被施加缓慢状态。"),
    ]),
    ("火之源泉", "火", [
        ("火元素爆发", "元素爆发", 1, "目标受到 20 点火属性伤害。"),
        ("火元素诅咒", "元素诅咒", 2, "直到你下个回合开始前，目标受到任何伤害来源的土属性和冰属性伤害时，受到额外 5 点伤害。"),
        ("爆裂", "其他", 3, "目标受到 10 点火属性伤害并被施加动摇状态。"),
        ("烟雾", "其他", 3, "目标损失 20 点 MP 并被施加虚弱状态。"),
    ]),
    ("电之源泉", "电", [
        ("电元素爆发", "元素爆发", 1, "目标受到 20 点电属性伤害。"),
        ("电元素诅咒", "元素诅咒", 2, "直到你下个回合开始前，目标受到任何伤害来源的土属性和火属性伤害时，受到额外 5 点伤害。"),
        ("静电", "其他", 3, "目标受到 10 点电属性伤害并被施加缓慢状态。"),
        ("雷鸣", "其他", 3, "目标损失 20 点 MP 并被施加眩晕状态。"),
    ]),
    ("冰之源泉", "冰", [
        ("冰元素爆发", "元素爆发", 1, "目标受到 20 点冰属性伤害。"),
        ("冰元素诅咒", "元素诅咒", 2, "直到你下个回合开始前，目标受到任何伤害来源的风属性和电属性伤害时，受到额外 5 点伤害。"),
        ("冻伤", "其他", 3, "目标受到 10 点冰属性伤害并被施加虚弱状态。"),
        ("寒冷", "其他", 3, "目标损失 20 点 MP 并被施加动摇状态。"),
    ]),
]

RESOURCE_GROUPS = [
    {
        "class": "符印使",
        "kind": "符印",
        "intro": "每次习得「符印术」学会 2 种符印；同一时间至多维持【符印术技能等级+1】个已激活符印，一个生物最多同时携带 1 个符印。花费 2 点物资点（库存动作）创造 1 个已习得符印：施加于自己、能看见的盟友，或以一件武器执行一次不造成伤害的顺势攻击，把复制品施加给所有命中的敌人（每份复制品单独计入激活上限）。",
    },
    {
        "class": "咏唱师",
        "kind": "音量",
        "intro": "每段乐章由「音量 + 调式 + 音色」组成，每个回合只能咏唱一段乐章。音量决定精神值消耗与目标；调式决定伤害类型、异常状态、属性与恢复类型；音色决定具体效果。",
    },
    {
        "class": "咏唱师",
        "kind": "调式",
        "intro": "首次习得「魔法咏唱」时掌握全部三种音量，并选择 1 种调式与 1 种音色；此后每再习得 1 级，可再选 1 种调式或音色。",
    },
    {
        "class": "咏唱师",
        "kind": "音色",
        "intro": "音色文本中的【调式…】占位由所选调式填入；等级加成与限制以技能原文为准。",
    },
    {
        "class": "舞者",
        "kind": "舞蹈",
        "intro": "每习得 1 级「舞蹈」学会 1 种舞蹈。冲突中每回合限 1 次（不视为行动）：未装备职业限定防具时可花 10 点精神值表演；若本场景的上一回合表演过不同舞蹈，则消耗降为 5 点。",
    },
    {
        "class": "变种人",
        "kind": "野兽形态",
        "intro": "每习得 1 级「野兽变异」学会 1 种野兽形态。作为一次行动，消耗当前生命值的三分之一（向下取整），显现至多 2 种已习得形态的效果。",
    },
    {
        "class": "念力师",
        "kind": "念力天赋",
        "intro": "每习得 1 级「念力天赋」获得 1 个天赋。触发天赋时，若脑波命刻未填满，可花【5+已填刻度×5】点精神值使其生效（每次触发只能选 1 种天赋、同一天赋每次只能使用 1 次），结算后填充 1 格。脑波命刻共 4 格，每个场景开始时清空。",
    },
    {
        "class": "园艺师",
        "kind": "魔种",
        "intro": "每习得 1 级「植生术」发现 1 种魔种；冲突中可作为一次行动花 20 点精神值种下 1 种已发现的魔种。魔种的效果取决于对应生长命刻的已填格数（花园与生长规则详见规则书）。",
    },
    {
        "class": "唤灵师",
        "kind": "祈唤",
        "intro": "每个场景中有 2 种可用的元素源泉（风、土、火、电、冰，由 GM 告知）。作为一次行动花 5 点精神值进行一次祈唤，效果作用于一个你能看见的目标。SL1 可用「元素爆发」，SL2 追加「元素诅咒」，SL3 可用全部祈唤。达到 20 / 40 级时：造成伤害的祈唤 +5 / +10；恢复 HP 或 MP 的祈唤 +10 / +20。",
    },
    {
        "class": "美食家",
        "kind": "食材",
        "intro": "每份美食用 2~3 份食材；食材共有 5 种口味（苦、咸、酸、甜、鲜）。在定居点休息获得【烹饪技能等级】份；旅行移动骰后获得【旅行厨师技能等级×2】份；上限【10+烹饪技能等级×5】份，使用前不会腐坏。",
    },
    {
        "class": "美食家",
        "kind": "美食效果",
        "intro": "首次使用某个口味组合时掷 d10 决定其效果并记入食谱，之后该组合固定产生该效果；食谱中每个组合的效果应互不相同。效果 5–10 只可在冲突场景中生效。",
    },
    {
        "class": "美食家",
        "kind": "口味组合",
        "intro": "5 种口味两两组合（可重复）共 15 种组合，每种组合在食谱中对应 1 个效果（1–10）。",
    },
    {
        "class": "死灵法师",
        "kind": "数值池",
        "intro": "悼亡点通过「超越死亡领域」获得（上限为【超越死亡领域技能等级+1】），「恐惧为钥」也可获得；「丧钟为谁而鸣」每次消耗 1 点。生命值降至 0 时失去所有悼亡点。",
    },
    {
        "class": "商人",
        "kind": "数值池",
        "intro": "贸易点上限为【贸易之风技能等级+3】（创建角色时学会贸易之风则起始 2 点）。「我听说过！」与「私藏货品」各花 1 点；「贸易之风」的额外选项每次花 2 点。",
    },
    {
        "class": "卡牌大师",
        "kind": "摘要",
        "intro": "「魔力套牌」提供牌库、手牌与弃牌堆。冲突中作为一次行动，可消耗至多【10+技能等级×5】点精神值，每消耗 5 点便可丢弃并结算 1 张手牌（至多 5 张，需组成一种牌型），再抽取等量卡牌。",
    },
    {
        "class": "机师",
        "kind": "摘要",
        "intro": "「个人载具」：获得载具时选择 1 个框架与 3 个不同模块（此后每再习得 1 级个人载具 +2 个模块）；驾驶时最多激活【个人载具技能等级+2】个模块，休息时可自由调整激活状态。",
    },
    {
        "class": "旅人",
        "kind": "摘要",
        "intro": "「忠实伙伴」：创建一个 5 级 NPC（物种为野兽、构装体、元素或植物）作为伙伴；它的最大生命值为【（技能等级×伙伴的基础力量骰尺寸）+你等级的一半】，命中与施法检定获得【技能等级】加值，至多拥有 2 种基础攻击方式，不会升级。",
    },
    {
        "class": "秘仪师",
        "kind": "已有页签",
        "intro": "阿尔卡纳已有独立的「阿尔卡纳」页签（资料库）与角色卡栏位；此处不重复收录。",
    },
    {
        "class": "修补匠",
        "kind": "已有页签",
        "intro": "造物已有独立入口（角色卡「造物」与编辑器「阿尔卡纳与造物」页签的建造器与进度账本）；此处不重复收录。",
    },
    {
        "class": "修补匠",
        "kind": "小工具",
        "intro": "「小工具」每习得 1 级获得 1 项装置增益：新类型的「基础」、已有「基础」类型的「进阶」、或已有「进阶」类型的「顶级」。装置类型共三种：炼金装置、注魔装置、魔导装置；下表按基础 / 进阶 / 顶级列出各自的增益。角色卡与编辑器「职业」页签的「职业资源记录」可记录每个装置已选到的层级。",
    },
]


def build_resources(wb: openpyxl.Workbook) -> list[dict[str, Any]]:
    ws = wb["扩展技能表"]
    ws2 = wb["扩展技能"]
    resources: list[dict[str, Any]] = []

    def cell(sheet: Any, row: int, col: int) -> str:
        return txt(sheet.cell(row=row, column=col).value)

    def add(cls: str, kind: str, name: Any, *, text: str = "", note: str = "",
            rows: list[tuple[str, str]] | None = None, tags: list[str] | None = None) -> None:
        target = txt(name)
        if not target:
            return
        resources.append({
            "class": cls,
            "kind": kind,
            "name": target,
            "text": txt(text),
            "note": txt(note),
            "tags": list(tags or []),
            "rows": [[txt(a), txt(b)] for a, b in (rows or [])],
            "source": CLASS_SOURCES.get(cls, "核心规则书"),
        })

    # 符印使：扩展技能表 A20:B38
    for r in range(20, 39):
        add("符印使", "符印", cell(ws, r, 1), text=cell(ws, r, 2))
    # 咏唱师：音量在「扩展技能」C/E/H 列，调式与音色在「扩展技能表」
    for r in range(20, 23):
        add("咏唱师", "音量", cell(ws2, r, 3), rows=[
            ("消耗", cell(ws2, r, 5)),
            ("目标", cell(ws2, r, 8)),
        ])
    for r in range(40, 48):
        add("咏唱师", "调式", cell(ws, r, 1), rows=[
            ("伤害类型", cell(ws, r, 2)),
            ("异常状态", cell(ws, r, 3)),
            ("属性", cell(ws, r, 4)),
            ("恢复类型", cell(ws, r, 5)),
        ])
    for r in range(48, 55):
        add("咏唱师", "音色", cell(ws, r, 1), text=cell(ws, r, 2))
    # 舞者：扩展技能表 A1:C17
    for r in range(1, 18):
        add("舞者", "舞蹈", cell(ws, r, 1), rows=[("持续", cell(ws, r, 2))], text=cell(ws, r, 3))
    # 变种人：扩展技能表 A60:B71
    for r in range(60, 72):
        add("变种人", "野兽形态", cell(ws, r, 1), text=cell(ws, r, 2))
    # 念力师：扩展技能表 A80:C88
    for r in range(80, 89):
        add("念力师", "念力天赋", cell(ws, r, 1), rows=[("触发事件", cell(ws, r, 2))], text=cell(ws, r, 3))
    # 园艺师：扩展技能表 A90:H109（描述 + 三组「刻度段 / 效果」）
    for r in range(90, 110):
        rows = []
        for c in (3, 5, 7):
            if cell(ws, r, c) and cell(ws, r, c + 1):
                rows.append((f"生长命刻 {cell(ws, r, c)}", cell(ws, r, c + 1)))
        add("园艺师", "魔种", cell(ws, r, 1), note=cell(ws, r, 2), rows=rows)
    # 唤灵师：能力源于 CHM 扩展书（20 条祈唤）
    for source, element, invocations in INVOCATIONS:
        for name, kind, sl, effect in invocations:
            add("唤灵师", "祈唤", name, text=effect, rows=[
                ("元素源泉", f"{source}（伤害类型：{element}）"),
                ("祈唤类型", kind),
                ("解锁", f"元素祈唤 {sl} 级"),
            ])
    # 美食家：食材规则、美食效果 d10 表（CHM）与 15 种口味组合
    add("美食家", "食材", "食材与口味",
        text="获得食材时掷 d6 决定口味（1 苦、2 咸、3 酸、4 甜、5 鲜、6 由你决定并自行命名）；也可以在商店购买：随机口味 10z/份，指定口味 20z/份。",
        rows=[("口味（d6）", "1 苦 · 2 咸 · 3 酸 · 4 甜 · 5 鲜 · 6 由你决定")])
    for idx, effect in enumerate(FOOD_EFFECTS, 1):
        add("美食家", "美食效果", f"效果 {idx}", text=effect)
    flavors = ["苦", "咸", "酸", "甜", "鲜"]
    for i in range(len(flavors)):
        for j in range(i, len(flavors)):
            add("美食家", "口味组合", f"【{flavors[i]}，{flavors[j]}】",
                note="首次使用该组合时掷 d10 决定效果并记入食谱；之后固定为该效果。")
    # 数值池与摘要
    add("死灵法师", "数值池", "悼亡点",
        text="通过「超越死亡领域」或「恐惧为钥」获得；「丧钟为谁而鸣」每次消耗 1 点；生命值降至 0 时失去所有悼亡点。")
    add("商人", "数值池", "贸易点",
        text="在可进行商业活动的区域休息后获得；也可通过「真正宝藏」获得。「我听说过！」与「私藏货品」各消耗 1 点；「贸易之风」的额外选项每次消耗 2 点。")
    add("卡牌大师", "摘要", "魔力套牌（牌库 / 手牌 / 弃牌堆）",
        text="牌库、手牌与弃牌堆属于冲突中的动态资源；牌型/卡牌组合的完整规则见扩展规则书。本工具暂不提供牌型裁定，仅在此保留摘要。")
    add("机师", "摘要", "个人载具（框架 / 模块）",
        text="载具由 1 个框架与若干模块组成；激活装甲模块会替代原防具，激活武装模块会占用主手/副手武器栏位。框架与模块的完整列表见扩展规则书；本工具暂不提供载具配装。")
    add("旅人", "摘要", "伙伴",
        text="伙伴是 5 级 NPC（物种为野兽、构装体、元素或植物），不会升级，至多拥有 2 种基础攻击方式；完整伙伴规则见「忠实伙伴」技能。")
    add("秘仪师", "已有页签", "阿尔卡纳",
        text="阿尔卡纳已有独立的「阿尔卡纳」页签（资料库）与角色卡栏位（上限 6）。")
    add("修补匠", "已有页签", "造物",
        text="造物已有独立入口：角色卡「造物」与编辑器「阿尔卡纳与造物」页签的建造器、进度账本。")
    # 修补匠：小工具（核心规则书 装置类型三页）
    add("修补匠", "小工具", "炼金装置",
        text="用物资行动快速制作混合药剂：在已解锁的混合药剂类型（基础 / 高级 / 最高）中选择一种并支付对应物资点；"
             "掷相应数量的 d20，把一枚骰子分配给目标表、一枚分配给效果表，其余弃掉，再描述混合后的效果。"
             "目标表：1–6 自己或场景中一个可见盟友；7–11 一个可见敌人；12–16 自己与所有盟友；17–20 场景中所有敌人。"
             "效果表：任意—20 点毒属性伤害或恢复 30 HP；1–2 一项两项属性骰提升一级（最高 d12）至你下回合结束"
             "（1 为 DEX/MIG，2 为 INS/WLP）；3–8 按风 / 电 / 暗 / 土 / 火 / 冰造成 20 点伤害（20 级 30 点、40 级 40 点）；"
             "9–11 对对应的两种属性伤害获得抗性至场景结束（9 风+火，10 电+冰，11 暗+土）；12 愤怒；13 中毒；"
             "14 眩晕、动摇、缓慢与虚弱；15 移除全部状态；16–17 恢复 50 HP 与 50 MP；18 恢复 100 HP；19 恢复 100 MP；"
             "20 恢复 100 HP 与 100 MP。",
        rows=[
            ("基础增益", "解锁基础混合药剂：3 点物资点，掷 2 个 d20。"),
            ("进阶增益", "解锁高级混合药剂：4 点物资点，掷 3 个 d20。"),
            ("顶级增益", "解锁最高混合药剂：5 点物资点，掷 4 个 d20。"),
        ])
    add("修补匠", "小工具", "注魔装置",
        text="当你用攻击命中一个或多个目标时，可花 2 点物资点制造并应用一个灌注；制造与使用灌注属于该次武器攻击动作的一部分，"
             "同一攻击不能灌注多次。攻击具有多种伤害类型时，对每个被命中的目标分别应用灌注效果。",
        rows=[
            ("基础增益", "基础灌注：低温（额外 5 点冰伤）、焦火（额外 5 点火伤）、电压（额外 5 点电伤）——伤害类型变为对应属性。"),
            ("进阶增益", "高级灌注：疾风（风）、驱邪（光）、地震（土）、暗影（暗），各额外 5 点伤害并改变伤害类型。"),
            ("顶级增益", "最高灌注：吸血（仅对单一目标；恢复等于目标已损失 HP 一半的 HP 或 MP）、毒液（额外 5 点伤害、改为毒属性，每个被命中的生物中毒）。"),
        ])
    add("修补匠", "小工具", "魔导装置",
        text="魔科技类装置；三个层级各自解锁一项能力，效果如下。",
        rows=[
            ("基础增益", "魔科技篡夺：使用一个动作、花费 10 MP，对附近一个可见的士兵级构装体进行【INS+INS】对抗检定；成功则取得其控制权直到场景结束。"
                         "同一时间只能控制 1 个构装体，可随时释放；被自己或盟友伤害时也会释放。"),
            ("进阶增益", "魔加农：物资行动并花 3 点物资点，制造一把双手远程火器「魔加农」（命中【DEX+INS】+1，伤害【HR+10】，无特性）；"
                         "伤害类型选风 / 电 / 土 / 火 / 冰 / 物理。再制造新的魔加农时旧的会碎裂。"),
            ("顶级增益", "魔法球：开发 3 个魔法球原型，各自复制元素 / 熵 / 灵魂学派中的一个法术（20 级 +2，40 级再 +2）。"
                         "物资行动并花 2 点物资点制造一个魔法球，立即免费施放一个已开发原型的法术（照常消耗 MP 并进行施法检定），魔法球用后摧毁。"),
        ])
    return resources


# ---------------------------------------------------------------------------
# Bestiary
# ---------------------------------------------------------------------------
SPECIES = ["野兽", "构装体", "恶魔", "元素生物", "类人生物", "魔兽", "植物", "不死生物"]
HEADER_RE = re.compile(
    r"^\s*(?P<name>.+?)\s+Lv\s*(?P<level>\d+)\s*[^\w\s]*\s*(?P<species>"
    + "|".join(SPECIES)
    + r")\s*$"
)
SECTION_RE = re.compile(r"^\s*(基础攻击|咒语|其他动作|特殊规则)\s*$")


def load_rulebook_pages() -> dict[int, str]:
    raw = RULEBOOK_PATH.read_text(encoding="utf-8")
    parts = re.split(r"<<<PAGE (\d+)>>>", raw)
    return {int(parts[i]): parts[i + 1] for i in range(1, len(parts), 2)}


def is_junk_line(line: str) -> bool:
    stripped = line.strip()
    if not stripped:
        return True
    if stripped in ("W", "CHAPTER") or stripped.startswith("CHAPTER"):
        return True
    if re.fullmatch(r"\d{0,3}\s*BESTIARY", stripped):
        return True
    if re.fullmatch(r"\d{3}", stripped):
        return True
    if stripped in SPECIES:
        return True
    return False


def extract_bestiary_entries(pages: dict[int, str]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for page in range(326, 356):
        for raw_line in pages.get(page, "").splitlines():
            if is_junk_line(raw_line):
                continue
            line = raw_line.strip()
            match = HEADER_RE.match(line)
            if match:
                if current is not None:
                    entries.append(current)
                current = {
                    "name": match.group("name").strip(),
                    "level": int(match.group("level")),
                    "species": match.group("species"),
                    "page": page,
                    "lines": [],
                }
            elif current is not None:
                current["lines"].append(line)
    if current is not None:
        entries.append(current)
    return entries


def detect_damage_type(text: str) -> str | None:
    for element in ("风", "雷", "土", "火", "冰", "光", "暗", "毒", "物理"):
        if element + "属性" in text or element + "伤害" in text:
            return element
    return None


def group_marked(lines: list[str], marker_re: re.Pattern[str]) -> list[str]:
    groups: list[str] = []
    for line in lines:
        if marker_re.match(line):
            groups.append(line.strip())
        elif groups:
            groups[-1] += line.strip()
    return groups


ATK_MARK_RE = re.compile(r"^(?:\$|aa)\s+")
SPELL_MARK_RE = re.compile(r"^h\s+")


def parse_attack(text: str) -> dict[str, Any]:
    match = re.match(
        r"^(?P<marker>\$|aa)\s+(?P<name>.+?)\s*[^\w\s]*\s*"
        r"【(?P<attrs>[^】]+)】\s*(?:\+(?P<hit>\d+))?\s*[^\w\s]*\s*"
        r"【HR\s*[+＋]\s*(?P<hr>\d+)】\s*(?P<desc>.*)$",
        text,
        flags=re.S,
    )
    if not match:
        no_hr = re.match(
            r"^(?P<marker>\$|aa)\s+(?P<name>.+?)\s*[^\w\s]*\s*"
            r"【(?P<attrs>[^】]+)】\s*(?:\+(?P<hit>\d+))?\s*[^\w\s]*\s*"
            r"(?P<desc>.*)$",
            text,
            flags=re.S,
        )
        if no_hr:
            attrs = re.findall(r"DEX|INS|MIG|WLP", no_hr.group("attrs"))
            desc = re.sub(r"\s+", " ", no_hr.group("desc")).strip()
            return {
                "name": no_hr.group("name").strip(),
                "kind": "special" if no_hr.group("marker") == "aa" else "basic",
                "attrs": attrs,
                "hitBonus": int(no_hr.group("hit") or 0),
                "hrBonus": 0,
                "damageType": detect_damage_type(desc),
                "description": desc,
                "parsed": True,
                "noDamage": True,
            }
        return {
            "name": re.sub(r"^(?:\$|aa)\s*", "", text)[:40],
            "kind": "special" if text.startswith("aa") else "basic",
            "attrs": [],
            "hitBonus": 0,
            "hrBonus": 0,
            "damageType": detect_damage_type(text),
            "description": re.sub(r"^(?:\$|aa)\s*", "", text),
            "parsed": False,
            "noDamage": False,
        }
    attrs = re.findall(r"DEX|INS|MIG|WLP", match.group("attrs"))
    desc = re.sub(r"\s+", " ", match.group("desc")).strip()
    return {
        "name": match.group("name").strip(),
        "kind": "special" if match.group("marker") == "aa" else "basic",
        "attrs": attrs,
        "hitBonus": int(match.group("hit") or 0),
        "hrBonus": int(match.group("hr")),
        "damageType": detect_damage_type(desc) or "物理",
        "description": desc,
        "parsed": True,
        "noDamage": False,
    }


def parse_bestiary_entry(entry: dict[str, Any]) -> dict[str, Any]:
    lines: list[str] = entry["lines"]
    body = "\n".join(lines)
    trait_index = next(
        (i for i, line in enumerate(lines) if re.match(r"^典型特质\s*[:：]", line)),
        -1,
    )
    description_lines = lines[:trait_index] if trait_index >= 0 else []
    traits: list[str] = []
    if trait_index >= 0:
        trait_text = re.sub(r"^典型特质\s*[:：]\s*", "", lines[trait_index])
        traits = [
            t.strip().rstrip(".。")
            for t in re.split(r"[,，、;；]", trait_text)
            if t.strip()
        ]

    stats_match = re.search(
        r"DEX\s*d(\d+)\s+INS\s*d(\d+)\s+MIG\s*d(\d+)\s+WLP\s*d(\d+)\s+"
        r"HP\s*(\d+)\D+?(\d+)\s*MP\s*(\d+)\s*Init\.\s*(-?\d+)",
        body,
        flags=re.S,
    )
    stats = None
    if stats_match:
        stats = {
            "dex": int(stats_match.group(1)),
            "ins": int(stats_match.group(2)),
            "mig": int(stats_match.group(3)),
            "wlp": int(stats_match.group(4)),
            "hp": int(stats_match.group(5)),
            "crisis": int(stats_match.group(6)),
            "mp": int(stats_match.group(7)),
            "init": int(stats_match.group(8)),
        }
    defense_match = re.search(r"DEF\s*([+-]\d+)\s+M\.DEF\s*([+-]\d+)", body)

    section_headers: list[tuple[int, str]] = []
    for i, line in enumerate(lines):
        header = SECTION_RE.match(line)
        if header:
            section_headers.append((i, header.group(1)))

    def section_lines(label: str) -> list[str]:
        for index, (line_no, header_label) in enumerate(section_headers):
            if header_label != label:
                continue
            end = section_headers[index + 1][0] if index + 1 < len(section_headers) else len(lines)
            return lines[line_no + 1:end]
        return []

    basic_lines = section_lines("基础攻击")
    attack_groups = group_marked(basic_lines, ATK_MARK_RE)
    attacks = [parse_attack(text) for text in attack_groups]
    spell_groups = group_marked(section_lines("咒语"), SPELL_MARK_RE)
    spells = [re.sub(r"^h\s+", "", text).strip() for text in spell_groups]
    other_actions = " ".join(section_lines("其他动作")).strip()
    special_rules = "\n".join(section_lines("特殊规则")).strip()

    return {
        "id": f"mob-{entry['page']}-{entry['name']}",
        "name": entry["name"],
        "level": entry["level"],
        "species": entry["species"],
        "page": entry["page"],
        "description": " ".join(description_lines).strip(),
        "traits": traits,
        "stats": stats,
        "def": int(defense_match.group(1)) if defense_match else 0,
        "mdef": int(defense_match.group(2)) if defense_match else 0,
        "attacks": attacks,
        "spells": spells,
        "otherActions": other_actions,
        "specialRules": special_rules,
        "source": "核心规则书",
    }


def build_bestiary() -> list[dict[str, Any]]:
    entries = extract_bestiary_entries(load_rulebook_pages())
    return [parse_bestiary_entry(entry) for entry in entries]


# ---------------------------------------------------------------------------
# Rulebook / v1.1 corrections
# ---------------------------------------------------------------------------
# The workbook's class sheet follows an older fan translation: ten class
# names and many skill names differ from the official Chinese rulebook, and
# several skill texts predate the official v1.1 errata.  The workbook itself
# stays untouched; the corrections live here so data.js can always be rebuilt
# reproducibly.  Old names are kept as aliases (see core.js) so heroes saved
# by earlier releases still load.

CLASS_RENAMES = {
    "奥灵使": "秘仪师",
    "拟兽使": "嵌合师",
    "暗刃骑士": "暗黑之刃",
    "元素使": "元素师",
    "熵术士": "熵师",
    "博学家": "博学士",
    "游说家": "吟唱者",
    "浪客": "游荡者",
    "御魂使": "灵师",
    "造物使": "修补匠",
}

# Which book each class comes from.  Displayed in the editor and the
# compendium so players know which expansion a class needs.  职业来源：
# 核心规则书 = the 15 core classes; the other 13 come from the three
# genre books (High Fantasy / Techno Fantasy / Natural Fantasy) and the
# two bonus-content classes (2022 Halloween / 2022 Christmas), which the
# official compendium labels "Bonus Content".  The app itself stays
# usable without owning any book.
CLASS_SOURCE_ORDER = ["核心规则书", "高度奇幻", "科技奇幻", "自然奇幻", "奖励内容"]

CLASS_SOURCES = {
    # 核心规则书
    "秘仪师": "核心规则书",
    "嵌合师": "核心规则书",
    "暗黑之刃": "核心规则书",
    "元素师": "核心规则书",
    "熵师": "核心规则书",
    "狂怒斗士": "核心规则书",
    "守护者": "核心规则书",
    "博学士": "核心规则书",
    "吟唱者": "核心规则书",
    "游荡者": "核心规则书",
    "神射手": "核心规则书",
    "灵师": "核心规则书",
    "修补匠": "核心规则书",
    "旅人": "核心规则书",
    "武器大师": "核心规则书",
    # 高度奇幻风格扩展
    "符印使": "高度奇幻",
    "咏唱师": "高度奇幻",
    "舞者": "高度奇幻",
    "指挥官": "高度奇幻",
    # 科技奇幻风格扩展
    "机师": "科技奇幻",
    "念力师": "科技奇幻",
    "变种人": "科技奇幻",
    # 自然奇幻风格扩展
    "美食家": "自然奇幻",
    "唤灵师": "自然奇幻",
    "商人": "自然奇幻",
    "园艺师": "自然奇幻",
    # 奖励内容 Bonus Content（2022 万圣节死灵法师 / 2022 圣诞节卡牌大师）
    "死灵法师": "奖励内容",
    "卡牌大师": "奖励内容",
}

SKILL_RENAMES = {
    "奥灵使": {
        "奥灵回响": "阿尔卡纳圆环",
        "奥灵疗愈": "阿尔卡纳再生",
        "契约与召唤": "绑定和召唤",
        "险境召唤": "紧急秘仪",
        "奥灵系仪式": "秘仪学派仪式",
    },
    "拟兽使": {
        "摄能为食": "吞噬",
        "野性之语": "野性交谈",
        "同源之毒": "恶性循环",
        "拟兽系仪式": "嵌合学派仪式",
        "形意咒法": "咒语模仿",
    },
    "暗刃骑士": {
        "痛楚": "苦痛",
        "身负黑血": "暗黑之血",
        "黑暗之心": "暗黑之心",
        "苦痛教训": "痛苦的教训",
        "暗影击": "暗影突袭",
    },
    "元素使": {
        "天灾骤降": "灾难",
        "元素系仪式": "元素学派仪式",
        "以械引咒": "咒语之刃",
    },
    "熵术士": {
        "灵智回流": "吸收心智",
        "熵系仪式": "熵系学派仪式",
        "窃取时间": "盗取时间",
    },
    "狂怒斗士": {
        "狂怒": "暴怒",
        "死战不退": "忍耐",
    },
    "守护者": {
        "防御精通": "防守掌握",
        "铁壁": "不动要塞",
        "挺身守护": "保护",
    },
    "博学家": {
        "灵光洞见": "灵光一闪",
        "集中心智": "集中",
        "记忆训练": "博闻强记",
    },
    "游说家": {
        "鼓舞": "激励",
        "予以信任": "我相信你",
        "巧舌如簧": "能言善辩",
    },
    "浪客": {
        "阴狠手段": "偷袭",
        "疾速身法": "迅捷",
        "后会有期": "待会再见",
        "窃取灵魂": "灵魂窃取",
    },
    "神射手": {
        "弹幕射击": "连续射击",
        "干涉火力": "交叉火力",
        "远程武器精通": "远程武器掌握",
        "威慑射击": "警告射击",
    },
    "御魂使": {
        "治愈之力": "疗愈能力",
        "御魂系仪式": "灵魂学派仪式",
        "法术支援": "支援魔法",
        "生命秘法": "活力魔法",
    },
    "造物使": {
        "应急用品": "紧急道具",
        "便携装置": "小工具",
        "药剂雨": "药水雨",
        "先见之明": "高瞻远瞩",
    },
    "旅人": {
        "忠诚伙伴": "忠实伙伴",
        "充足补给": "有备无患",
        "酒馆攀谈": "酒馆闲聊",
        "宝物猎人": "宝藏猎人",
        "见多识广": "通晓道路",
    },
    "武器大师": {
        "利刃风暴": "剑刃风暴",
        "碎骨": "碎骨击",
        "破防打击": "破甲击",
        "反击": "招架反击",
        "近战武器精通": "近战武器掌握",
    },
}

# Skill ranks corrected against Fabula Ultima v1.1 / the official online
# compendium.  Keys are (canonical class name, canonical skill name).
MAX_RANK_FIXES = {
    ("元素师", "咒语之刃"): 3,
    ("死灵法师", "恐惧为钥"): 5,
    ("死灵法师", "丧钟为谁而鸣"): 5,
    ("卡牌大师", "大还是小"): 5,
    ("卡牌大师", "再调度"): 2,
    ("卡牌大师", "陷阱卡"): 2,
    ("唤灵师", "涟漪"): 5,
}

SKILL_DESC_OVERRIDES = {
    # --- core rulebook classes ---
    ("熵师", "盗取时间"): (
        "在冲突场景中，作为一次行动，你可以消耗至多【技能等级×5】的精神值来干涉时间的流动。\n"
        "你每以此方式消耗5点精神值，便可从以下效果中选择一项触发：对一个你所能看见的生物施加迟缓状态；"
        "或一个你所能看见的生物解除迟缓状态；或一个你所能看见且处于迟缓状态的敌人失去【10+（技能等级×5）】的生命值；"
        "或一个你所能看见的生物可以执行一次类型为装备的顺势行动；"
        "或选择一个你所能看见的、本轮尚未进行过回合的盟友：该盟友可以在本轮中你的回合结束后立即进行自己的回合。\n"
        "在此技能的单次效果中，每个选项均只能选择一次。"
    ),
    ("狂怒斗士", "不屈意志"): (
        "当你援用羁绊或特质而消耗1点或更多物语点时，你可以从以下选项中选择一项额外增益获得："
        "你恢复等同于【技能等级×5】的生命值；或你恢复等同于【技能等级×5】的精神值；"
        "或自身解除任意一种异常状态。"
    ),
    ("狂怒斗士", "挑衅"): (
        "作为一次行动，你可以消耗5点精神值，对一个你能看见的敌人进行一次【力量+意志】对抗检定"
        "——然后描述你要如何挑衅他！如果你检定成功，目标便会被施加激怒，并且被迫将注意力集中在你身上"
        "（目标在选择攻击和攻击性法术的目标时必须尽量将你包括在内）。"
        "此强制效果会在你失去意识或离开场景时结束。如果该生物不再处于激怒状态，或者被其他角色成功挑衅，此效果同样会立即结束。\n"
        "你为此技能进行的【力量+意志】检定将获得等同于【技能等级】的修正值。"
    ),
    ("狂怒斗士", "忍耐"): (
        "当你执行防御行动时，如果选择不为其他生物提供掩护，便会恢复等同于"
        "【5+（技能等级×你的所有羁绊中最高的强度）】的生命值；此外你还需从力量或意志中选择其一，"
        "将所选属性的骰子等级视为比原本高一级（最多可提升至d12），持续至你的下个回合结束。"
    ),
    ("吟唱者", "谴责"): (
        "作为一次行动，你可以消耗5点精神值，对一个你能听见且能够理解你的语言的敌人执行一次"
        "【洞察+意志】对抗检定。如果你成功，该敌人失去等同于【技能等级×5】的精神值，"
        "并被施加眩晕或动摇（由你选择），且直至你的下个回合开始，任何伤害来源对该敌人都会造成等同于【技能等级】的额外伤害。\n"
        "你为此技能进行的【洞察+意志】检定将获得等同于【技能等级】的修正值。"
    ),
    ("游荡者", "灵魂窃取"): (
        "在冲突场景中，作为一次行动，你可以选择一个你能看见的敌人，随后执行一次【敏捷+意志】检定，"
        "难度等级等同于对方的魔防。在检定成功的情况下，如果目标的等级是小兵，你恢复等同于【技能等级】的物资点；"
        "如果目标的等级是精英或悍将，那么游戏主持人将给予你该目标的灵魂宝藏，这是一件物品，"
        "其金币价值不高于【目标等级×30】（如果目标是反派则改为×50）。灵魂宝藏会直接出现在你的背包内。"
        "一个生物至多只能被此技能成功窃取一次。\n"
        "你为此技能进行的【敏捷+意志】检定将获得等同于【技能等级】的修正值。"
    ),
    ("旅人", "忠实伙伴"): (
        "与你的团友一同协作，创建一个等级为5级、物种类型为野兽、构装体、元素或植物的NPC（见第302页）作为你的伙伴。"
        "该生物没有先攻修正且无法升级；可以拥有至多两种基础攻击方式；"
        "在进行命中检定和施法检定时可获得等同于【技能等级】的修正值；"
        "它的最大生命值等同于【（技能等级×伙伴的基础力量骰尺寸）＋你等级的一半】。\n"
        "你的伙伴在冲突中不会获得独立的回合，但你可以将自己的行动改为让它执行一次行动（每个回合限一次）。"
        "如果你的伙伴受到与回合相关的效果影响（见第77页），那么这些效果的结束时机将以你的回合为准。\n"
        "你的伙伴会随你一起进入或离开场景，并在休息时获得和你一样的收益。"
        "你的伙伴会在生命值归零时逃离场景，并在下一个你在场的场景开始时重新与你会合，"
        "它在与你会合时的生命值等同于它的危机值。"
    ),
    # --- expansion classes (v1.1) ---
    ("死灵法师", "恐惧为钥"): (
        "当你使一个或多个敌人失去生命值后，如果你已习得超越死亡领域技能，"
        "并且这些敌人中至少有一位正承受动摇和/或虚弱状态，你会获得1点悼亡点，"
        "并恢复等同于【技能等级×2】的精神值。"
    ),
    ("死灵法师", "丧钟为谁而鸣"): (
        "当你通过法术对一个或多个敌人造成伤害时，你可以消耗1点悼亡点。如果你这样做，选择一项："
        "选择其中一个敌人，该法术对其造成等同于【技能等级＋该敌人正承受的异常状态数量】的额外伤害；"
        "或在这些敌人的法术效果结算完毕后，使他们全部承受动摇状态。"
    ),
    ("卡牌大师", "连本带利，或是一无所有"): (
        "在你进行检定之前，你可以宣告“连本带利，或是一无所有”。如果你这样做，则在该次检定结束前，"
        "你掷出的任何骰子若掷出偶数，便视为该点数翻倍；其他骰子则视为掷出1。"
    ),
    ("卡牌大师", "大还是小"): (
        "当你通过魔力套牌结算一个牌型时：如果其中包含小丑牌和/或7，直至你的下个回合开始，"
        "你造成【技能等级】点额外伤害；如果其中包含小丑牌和/或1，直至你的下个回合开始，"
        "你受到的所有伤害减少【技能等级】点（在计算相性之前）；"
        "如果其中不包含任何小丑牌、1或7，你恢复【技能等级×2】的生命值。"
    ),
    ("卡牌大师", "魔力套牌"): (
        "你获得一套卡牌，且具有牌库、手牌和弃牌堆区域（见下页）。\n"
        "在冲突场景中，作为一次行动，你可以消耗至多【10+（技能等级×5）】点精神值（至少消耗10点）。"
        "如果你这样做，则你每以此方式消耗5点精神值，便可从手牌中丢弃并结算1张卡牌"
        "（单次行动中至多5张，且这些卡牌需要能形成一种卡牌组合）。"
        "在你结算该卡牌组合的效果（如有）后，从牌库中抽取等量的卡牌。"
    ),
    ("卡牌大师", "再调度"): (
        "在你的回合中，当你用攻击命中一个或多个敌人时，你可以丢弃至多【技能等级＋1】张卡牌。"
        "如果你这样做，抽取等量的卡牌。"
    ),
    ("卡牌大师", "陷阱卡"): (
        "当一个你能看见的敌人结算一次攻击、目标、技能或法术行动后，你可以丢弃至多"
        "【技能等级＋1】张为小丑牌、或花色符合该敌人行动所对应伤害类型的卡牌"
        "（冰=攻击，火=目标，土=技能，风=法术）。如果你这样做，抽取等量的卡牌；"
        "然后你可以免费执行一次施法行动，施放一个精神值总消耗不高于【技能等级×5】的法术"
        "（你仍需支付该法术的精神值消耗）；直到你的下个回合开始前，你无法再次使用此技能。"
    ),
    ("机师", "灵活配置"): (
        "当你正驾驶你的个人载具时，你可以执行装备或防御行动，选择数量最多为【技能等级】的已启用模块，"
        "并将它们停用。如果你这样做，你可以再选择数量最多为【技能等级】的已停用模块，并将它们启用。"
    ),
}

# Small in-place text fixes applied to a skill description before the global
# name replacements run (keys are canonical class/skill names).
SKILL_DESC_REPLACEMENTS = {
    ("嵌合师", "咒语模仿"): (
        (
            "生物施放法术时，可以选择习得此法术",
            "生物施放法术并结算其效果后，可以选择习得此法术",
        ),
    ),
}

# Official free-benefit wording for classes whose xlsx text used the older
# fan translation.  Classes with "无" in the workbook get an empty string.
CLASS_FREE_TEXT = {
    "嵌合师": "你可以施展效果属于仪式学派的仪式魔法。",
    "元素师": "你可以施展效果属于仪式学派的仪式魔法。",
    "熵师": "你可以施展效果属于仪式学派的仪式魔法。",
    "灵师": "你可以施展效果属于仪式学派的仪式魔法。",
    "暗黑之刃": "获得装备职业近战武器和职业防具的能力。",
    "狂怒斗士": "获得装备职业近战武器和职业防具的能力。",
    "守护者": "获得装备职业防具和职业盾牌的能力。",
    "神射手": "获得装备职业远程武器和职业盾牌的能力。",
    "武器大师": "获得装备职业近战武器和职业盾牌的能力。",
    "指挥官": "获得装备职业近战武器和职业远程武器的能力。",
    "机师": "获得装备职业近战武器和职业远程武器的能力。",
    "修补匠": "你可以发起造物。",
}


def _make_string_replacer(replacements: list[tuple[str, str]]):
    """Single-pass literal replacement over a JSON-like tree.

    The result of one replacement is never scanned again, so a renamed skill
    (e.g. 碎骨 → 碎骨击) can never be rewritten twice into 碎骨击击.
    """
    ordered = sorted(replacements, key=lambda item: -len(item[0]))
    mapping = dict(ordered)
    pattern = re.compile("|".join(re.escape(old) for old, _ in ordered))

    def replace(value: str) -> str:
        return pattern.sub(lambda match: mapping[match.group(0)], value)

    return replace


def _replace_in_strings(node: Any, replace: Any) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            if isinstance(value, str):
                node[key] = replace(value)
            else:
                _replace_in_strings(value, replace)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            if isinstance(value, str):
                node[index] = replace(value)
            else:
                _replace_in_strings(value, replace)


def apply_rulebook_corrections(data: dict[str, Any]) -> None:
    classes = data["classes"]
    pending_aliases: list[tuple[dict[str, Any], str]] = []

    # 1. Rename classes / skills, remembering the old names for migrations.
    for cls in classes:
        old_class = cls["name"]
        new_class = CLASS_RENAMES.get(old_class, old_class)
        if new_class != old_class:
            pending_aliases.append((cls, old_class))
        cls["name"] = new_class
        cls["source"] = CLASS_SOURCES.get(new_class, "核心规则书")
        skill_map = SKILL_RENAMES.get(old_class, {})
        for skill in cls["skills"]:
            old_skill = skill["name"]
            new_skill = skill_map.get(old_skill, old_skill)
            if new_skill != old_skill:
                pending_aliases.append((skill, old_skill))
            skill["name"] = new_skill

    # 2. Free-benefit text and the flags derived from it.
    for cls in classes:
        free_text = CLASS_FREE_TEXT.get(cls["name"])
        if free_text is None:
            free_text = "" if cls["freeText"] == "无" else cls["freeText"]
        cls["freeText"] = free_text
        cls["training"] = parse_training(free_text)
        cls["ritual"] = "仪式" in free_text
        cls["engineering"] = ("工程" in free_text) or ("造物" in free_text)

    # 3. Skill ranks and description overrides / small fixes.
    for cls in classes:
        for skill in cls["skills"]:
            key = (cls["name"], skill["name"])
            if key in MAX_RANK_FIXES:
                skill["max"] = MAX_RANK_FIXES[key]
            if key in SKILL_DESC_OVERRIDES:
                skill["desc"] = SKILL_DESC_OVERRIDES[key]
            for old, new in SKILL_DESC_REPLACEMENTS.get(key, ()):
                skill["desc"] = skill["desc"].replace(old, new)
        cls["max_rank_total"] = sum(skill["max"] for skill in cls["skills"])

    # 4. Carry the official names into every other dataset (spell schools,
    #    hero-skill prerequisites/tags, quirks, cross references).
    # 狂怒 is also part of the class name 狂怒斗士, 反击 part of the heroic
    # skill 枪弹反击, and 碎骨 / 反击 are the short old forms of the new skill
    # names 碎骨击 / 招架反击.  Those short tokens must never be rewritten
    # everywhere; the explicit phrases below cover the real cross references.
    replacements: list[tuple[str, str]] = [
        ("反击技能", "招架反击技能"),
        ("进行反击时", "进行招架反击时"),
        ("碎骨技能", "碎骨击技能"),
        ("控熵学派", "熵系学派"),
        ("拟兽学派", "嵌合学派"),
        ("仪式系学派", "仪式学派"),
        ("熵士", "熵师"),
    ]
    replacements += [
        (old, new)
        for old, new in CLASS_RENAMES.items()
        if old not in {"狂怒", "反击", "碎骨"} and old not in new
    ]
    for skill_map in SKILL_RENAMES.values():
        replacements += [
            (old, new)
            for old, new in skill_map.items()
            if old not in {"狂怒", "反击", "碎骨"} and old not in new
        ]
    _replace_in_strings(data, _make_string_replacer(replacements))

    # 5. Keep old names as aliases (core.js resolves them when loading saves).
    for container, old_name in pending_aliases:
        container.setdefault("aliases", []).append(old_name)

    # 6. The official term for the entities is 阿尔卡纳; the app calls them
    #    奥灵 elsewhere, but class-skill texts should match the rulebook.
    for cls in classes:
        for skill in cls["skills"]:
            desc = skill["desc"]
            desc = desc.replace("奥灵学派", "秘仪学派").replace("奥灵", "阿尔卡纳")
            # OCR/icon artefacts from the xlsx.
            desc = desc.replace("（†）", "（⚡）").replace("（OO）", "（⚡）")
            skill["desc"] = desc

    # 7. Class source labels (display only; no rule is automated from them).
    data["classSources"] = list(CLASS_SOURCE_ORDER)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main() -> None:
    wb = openpyxl.load_workbook(XLSX_PATH, data_only=True)
    classes = build_classes(wb)
    spells = build_spells(wb)
    arcana = build_arcana(wb)
    basic_equipment = build_equipment()
    rare_equipment = build_rare_equipment()
    equipment = basic_equipment + rare_equipment
    traits = build_traits()
    resources = build_resources(wb)
    bestiary = build_bestiary()
    hero_skills = json.loads(HERO_SKILLS_PATH.read_text(encoding="utf-8"))
    quirks = json.loads(QUIRKS_PATH.read_text(encoding="utf-8"))

    # Normalise the extracted quick-reference entries.
    hero_skills = [
        {
            "name": txt(item.get("name")),
            "source": txt(item.get("source")),
            "prerequisite": txt(item.get("prerequisite")),
            "tags": item.get("tags") or [],
            "content": txt(item.get("content")),
        }
        for item in hero_skills
    ]
    quirks = [
        {
            "name": txt(item.get("name")),
            "source": txt(item.get("source")),
            "tags": item.get("tags") or [],
            "content": txt(item.get("content")),
        }
        for item in quirks
    ]

    data = {
        "meta": {
            "title": "最终物语 · 冒险工具箱",
            "version": 1,
            "classes": len(classes),
            "spells": len(spells),
            "arcana": len(arcana),
            "heroSkills": len(hero_skills),
            "quirks": len(quirks),
            "equipment": len(equipment),
            "resources": len(resources),
            "bestiary": len(bestiary),
            "sources": [
                "《Fabula Ultima 最终物语》核心规则书（汉化版）",
                "最终物语 自动角色卡 核心+扩展.xlsx",
                "英雄技能与奇能速查.html",
                "Fabula Ultima 官方 v1.1 勘误（fabulaultima.com）",
                "Fabula Ultima Online 职业与技能图鉴（职业/技能名与 v1.1 文本核对）",
                "核心规则书 游戏主持人章节：稀有装备与饰品设计（p.266-287）",
                "最终物语 自动角色卡 核心+扩展.xlsx：扩展技能表 / 扩展技能 / 美食（职业资源）",
                "《Fabula Ultima 最终物语》全扩展不全书 V1.0 CHM（高度 / 自然 / 科技奇幻扩展：职业资源规则与列表；职业所属扩展）",
                "最终物语 自动角色卡 核心+扩展.xlsx：「职业表」28 职业与扩展分组（职业来源对照）",
                "核心规则书：全部法术（38）/ 装备（95）/ 魔物（56）/ 阿尔卡纳（19）的来源均为核心规则书；扩展阿尔卡纳（如 Arcane Whispers）未收录",
            ],
        },
        "classes": classes,
        "spells": spells,
        "arcana": arcana,
        "heroSkills": hero_skills,
        "quirks": quirks,
        "equipment": equipment,
        "traits": traits,
        "resources": resources,
        "resourceKinds": RESOURCE_GROUPS,
        "bestiary": bestiary,
        "species": SPECIES,
    }
    apply_rulebook_corrections(data)

    (ROOT / "data.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (ROOT / "data.js").write_text(
        "window.FU_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )

    # Handy build report for validation.
    missing_stats = [b["name"] for b in bestiary if b["stats"] is None]
    unparsed_attacks = [
        f"{b['name']} / {a['name']}"
        for b in bestiary
        for a in b["attacks"]
        if not a["parsed"]
    ]
    missing_class_skills = [
        f"{c['name']} / {s['name']}" for c in classes for s in c["skills"] if not s["desc"]
    ]
    print(json.dumps(
        {
            "classes": len(classes),
            "classSkills": sum(len(c["skills"]) for c in classes),
            "missingClassSkillDescriptions": missing_class_skills,
            "classBySource": {s: sum(1 for c in classes if c.get("source") == s) for s in CLASS_SOURCE_ORDER},
            "classesWithoutSource": [c["name"] for c in classes if not c.get("source")],
            "spells": len(spells),
            "attackSpells": sum(1 for s in spells if s["attack"]),
            "arcana": len(arcana),
            "heroSkills": len(hero_skills),
            "quirks": len(quirks),
            "equipment": len(equipment),
            "rareEquipment": len(rare_equipment),
            "rareByKind": {
                kind: sum(1 for e in rare_equipment if e["kind"] == kind)
                for kind in ("armor", "shield", "accessory")
            },
            "traits": {k: len(v) for k, v in traits.items()},
            "resources": len(resources),
            "resourceByKind": {
                kind: sum(1 for r in resources if r["kind"] == kind)
                for kind in ("符印", "音量", "调式", "音色", "舞蹈", "野兽形态", "念力天赋", "魔种", "祈唤", "食材", "美食效果", "口味组合", "数值池", "摘要", "已有页签", "小工具")
            },
            "bestiary": len(bestiary),
            "species": {s: sum(1 for b in bestiary if b["species"] == s) for s in SPECIES},
            "missingStats": missing_stats,
            "bestiaryAttacks": sum(len(b["attacks"]) for b in bestiary),
            "unparsedAttacks": unparsed_attacks,
            "attackSpellsBySchool": {
                school: sum(1 for s in spells if s["attack"] and s["school"] == school)
                for school in ("元素师", "熵师", "灵师")
            },
        },
        ensure_ascii=False,
        indent=2,
    ))


if __name__ == "__main__":
    main()
