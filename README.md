# 🛡️ Hardness & Cover: D&D 5e

[![Foundry VTT](https://img.shields.io/badge/Foundry-v14.371-1682c4?style=flat-square&labelColor=444444)](https://github.com/y-deda-povis/HC-DND5e/blob/main/module.json)
[![DnD5e](https://img.shields.io/badge/DnD5e-v6.0.6%2B-1682c4?style=flat-square&labelColor=444444)](https://github.com/y-deda-povis/HC-DND5e/blob/main/module.json)
[![Latest Release](https://img.shields.io/github/v/release/y-deda-povis/HC-DND5e?style=flat-square&label=Latest%20release&color=1682c4&labelColor=444444)](https://github.com/y-deda-povis/HC-DND5e/releases/latest)

[Русский](#русский) · [English](#english)
Модуль сделан с использованием AI / The module is made using AI.

# Русский

**Hardness & Cover: D&D 5e** — модуль для Foundry VTT v14, расширяющий стандартные механики щитов в D&D 5e и вдохновлённый системой щитов из Pathfinder 2e.

Щиты перестают быть просто пассивным бонусом к классу брони и становятся полноценным тактическим инструментом. Блокируйте входящий урон, жертвуйте прочностью щита ради защиты персонажа, укрывайтесь за башенными щитами и используйте их в качестве оружия.

Модуль автоматизирует новые механики и предоставляет ведущему широкие возможности для их адаптации под домашние правила.

## ⚔️ Основные возможности

### 🛡️ Блок щитом

При получении входящего урона персонаж с экипированным щитом может заблокировать его (по умолчанию только Ведущий видит наносимый урон в карточке блока).

<img width="424" height="344" alt="image" src="https://github.com/user-attachments/assets/620c8241-657e-4065-9fdc-e488ee88d216" />

Каждый щит обладает характеристикой **«Твёрдость»**, определяющей количество поглощаемого урона. Оставшийся урон одновременно наносится персонажу и щиту.

Например, при блокировании 29 единиц урона щитом с твёрдостью 5:

<img width="298" height="377" alt="image" src="https://github.com/user-attachments/assets/cb3a7ac5-54e1-48b5-a6d9-d2d0b96fa692" />

Твёрдость может быть как фиксированным значением, так и формулой броска, например 2d6+1.

### 💔 Прочность и ремонт

Щиты обладают собственными очками здоровья, пределом поломки и состоянием:

- **Исправен** — сохраняет свои защитные свойства.
- **Сломан** — может частично потерять свою эффективность.
- **Уничтожен** — запас прочности полностью исчерпан.

Последствия поломки, штрафы к КБ, автоматическое снятие щитов и правила ремонта настраиваются ведущим.

Все характеристики и текущее состояние отображаются непосредственно в описании предмета.
<img width="753" height="420" alt="image" src="https://github.com/user-attachments/assets/4bf0bfff-1be5-45b1-94b8-ceebc9c2771e" />


### 🏰 Укрытие за щитом (по умолчанию доступно в шаблоне Башенного щита в "Действиях со щитом")

Владельцы башенных щитов могут укрываться за ними, получая дополнительные бонусы к классу брони и спасброскам Ловкости.

### ⚔️ Удар щитом

Используйте щит не только для защиты, но и для нападения.

Модуль позволяет создать оружие на основе экипированного щита, характеристики которого можно дополнительно настроить средствами системы D&D 5e.

<img width="401" height="214" alt="image" src="https://github.com/user-attachments/assets/6876015f-0bac-44f6-8f8a-a2cd689f6371" />

### 📚 Пользовательские шаблоны

Создавайте собственные разновидности щитов с различной твёрдостью, прочностью и пределом поломки.

Система шаблонов позволяет быстро применять подготовленные характеристики к существующим предметам, упрощая создание обычных, магических и уникальных щитов.

## ⚙️ Настройки и кастомизация

Hardness & Cover позволяет адаптировать механики под потребности вашей игровой группы.

Ведущему доступны:

- Выбор ресурса, затрачиваемого при блокировании.
- Настройка получателей запроса и таймера блокирования.
- Скрытие информации о входящем уроне.
- Ограничение источников блокируемого урона.
- Настройка последствий поломки и правил ремонта.
- Создание пользовательских шаблонов щитов.
- Различные темы карточек результатов в чате.
- Звуковые эффекты повреждения, поломки и уничтожения.
- Макросы управления доступностью блокирования.

Для быстрого начала игры предусмотрен готовый набор настроек **«Как задумано»**, который можно в дальнейшем изменить под свои предпочтения.

<img width="914" height="984" alt="image" src="https://github.com/user-attachments/assets/4de20ae6-e180-481c-8f5f-12cdbf089577" />

Для быстрой настройки имеющегося щита нажмите по нему ПКМ, Изменить, и увидите кнопку Настроить в окне щита

<img width="618" height="567" alt="image" src="https://github.com/user-attachments/assets/418e106d-e240-4dd4-b2e8-f2be9f48ec9b" />


## 🔗 Совместимость

| Параметр | Версия |
|---|---|
| Foundry VTT | v14 |
| D&D 5e | 6.0.6+ |
| Проверенная версия Foundry VTT | 14.371 |
| Проверенная версия D&D 5e | 6.1.2 |
| Локализация | Русский / English |

Модуль поддерживает штатное применение урона D&D 5e. В таблице приведены проверенные версии дополнительных модулей.

| Модуль | Проверенная версия |
|---|---|
| Midi-QOL | 14.7.3 |
| Dynamic Active Effects (DAE) | 14.6.12 |
| Tidy 5e Sheets | 15.2.0 |
| Coven’s Automation Toolkit (CAT) | 0.1.14 |
| Cauldron of Plentiful Resources | 2.1.14 |
| Gambit’s Premades | 3.0.8 |
| Face and Back | 1.7.0 |

Для Midi-QOL и DAE используйте ветку D&D 6. Сборка CPR 2.1.14 предварительная.

### Рекомендуемые модули

- [Руки на токене](https://github.com/che6ip/Token-hands/)
- [D&D 5e: Руки на токене](https://github.com/che6ip/Token-hands-DnD5e)

## 📥 Установка

1. Откройте раздел дополнительных модулей Foundry VTT.
2. Нажмите «Установить модуль».
3. Вставьте адрес манифеста:

`https://github.com/y-deda-povis/HC-DND5e/releases/latest/download/module.json`

4. Установите и активируйте модуль в своём игровом мире.

Для ручной установки воспользуйтесь разделом [Releases](https://github.com/y-deda-povis/HC-DND5e/releases).

## 💬 Обратная связь

Если вы обнаружили ошибку, столкнулись с проблемой совместимости или хотите предложить новую механику, воспользуйтесь разделом [Issues](https://github.com/y-deda-povis/HC-DND5e/issues).

Буду рад вашим отзывам и впечатлениям от использования модуля в реальных игровых сессиях.

Если вам понравился модуль, поддержите его, поставив ⭐ звезду репозиторию.

---

# English

**Hardness & Cover: D&D 5e** is a module for Foundry VTT v14 that expands the standard shield mechanics of D&D 5e, inspired by the shield mechanics of Pathfinder 2e.

Shields become more than just a passive bonus to Armor Class — they become полноценные tactical tools. Block incoming damage, sacrifice your shield's durability to protect your character, take cover behind tower shields, and use shields as weapons.

The module automates these mechanics while providing GMs with extensive customization options to accommodate their own house rules.

## ⚔️ Key Features

### 🛡️ Shield Block

When taking incoming damage, a character with an equipped shield can choose to block it.

Each shield has a **Hardness** value that determines how much damage it absorbs. Any remaining damage is dealt to both the character and the shield.

For example, blocking 18 damage with a shield that has a Hardness of 5:

| Attribute | Value |
|---|---:|
| Incoming damage | 18 |
| Absorbed damage | 5 |
| Damage to character | 13 |
| Damage to shield | 13 |

Hardness can be defined as either a fixed value or a roll formula for example, 2d6+1.

### 💔 Durability & Repair

Shields have their own Hit Points, Broken Threshold, and condition:

- **Intact** — retains its defensive properties.
- **Broken** — may lose some of its effectiveness.
- **Destroyed** — its durability is completely depleted.

The GM can customize the consequences of breaking a shield, AC penalties, automatic unequipping, and repair rules.

All relevant attributes and the shield's current condition are displayed directly in the item description.

### 🏰 Take Cover

Characters wielding tower shields can take cover behind them, gaining additional bonuses to Armor Class and Dexterity saving throws.

### ⚔️ Shield Bash

Use your shield for offense as well as defense.

The module allows you to create a weapon based on an equipped shield and customize its properties using the standard D&D 5e system tools.

### 📚 Custom Shield Templates

Create your own shield variants with different Hardness values, Hit Points, and Broken Thresholds.

Custom templates allow you to quickly apply predefined attributes to existing items, simplifying the creation of mundane, magical, and unique shields.

## ⚙️ Configuration & Customization

Hardness & Cover allows you to adapt its mechanics to the needs of your gaming group.

Available configuration options include:

- Configurable resources consumed by Shield Block.
- Shield Block prompt recipients and decision timer.
- Hidden incoming damage values.
- Restrictions on eligible damage sources.
- Custom shield-breaking consequences and repair rules.
- User-defined shield templates.
- Multiple chat card themes.
- Sound effects for shield damage, breaking, and destruction.
- Macros for controlling Shield Block availability.

The **As Intended** preset provides a ready-to-play configuration that can be further customized to suit your preferences.

To quickly configure an existing shield, right‑click it, select “Edit,” and you’ll see the “Configure” button in the shield window.

## 🔗 Compatibility

| Requirement | Version |
|---|---|
| Foundry VTT | v14 |
| D&D 5e | 6.0.6+ |
| Verified Foundry VTT version | 14.371 |
| Verified D&D 5e version | 6.1.2 |
| Localization | English / Русский |

The module supports standard D&D 5e damage application. The table lists the optional modules tested together.

| Module | Tested version |
|---|---|
| Midi-QOL | 14.7.3 |
| Dynamic Active Effects (DAE) | 14.6.12 |
| Tidy 5e Sheets | 15.2.0 |
| Coven’s Automation Toolkit (CAT) | 0.1.14 |
| Cauldron of Plentiful Resources | 2.1.14 |
| Gambit’s Premades | 3.0.8 |
| Face and Back | 1.7.0 |

Use the D&D 6 release channel for Midi-QOL and DAE. CPR 2.1.14 is a pre-release.

### Recommended Modules

- [Token Hands](https://github.com/che6ip/Token-hands/)
- [D&D 5e: Token Hands](https://github.com/che6ip/Token-hands-DnD5e)

## 📥 Installation

1. Open the Add-on Modules tab in Foundry VTT.
2. Click Install Module.
3. Paste the following manifest URL:

`https://github.com/y-deda-povis/HC-DND5e/releases/latest/download/module.json`

4. Install and enable the module in your game world.

For manual installation, visit the [Releases](https://github.com/y-deda-povis/HC-DND5e/releases) page.

## 💬 Feedback & Support

If you encounter a bug, experience compatibility issues, or have suggestions for new features, please visit the [Issues](https://github.com/y-deda-povis/HC-DND5e/issues) section.

Feedback and experiences from actual gameplay are always welcome.

If you enjoy the module, consider supporting it by giving the repository a ⭐ star.

---

## 📜 License / Лицензия

GNU General Public License v3.0 (GPL-3.0)

**Author / Автор:** y_deda_povis

[License](LICENSE) · [Changelog](CHANGELOG.md) · [Releases](https://github.com/y-deda-povis/HC-DND5e/releases)
