-- name: Full Bright 26.2
-- id: fullbright262
-- version: 1.0.1
-- author: Glaxyias
-- description: Toggle Full Bright on and off with the G key. Makes dark places look like daytime.

local SENTINEL = 0.9876543
local DEFAULT_GAMMA = 0.5
local RELOAD_HINT = "Reload page to finish Full Bright"
local RELOAD_CHAT = "Full Bright: reload this page to finish (F5 or refresh)."
local RELOAD_ON_CHAT = "Full Bright ON. Reload this page to see in the dark."
local RELOAD_NOTIFY = "Reload this page to finish Full Bright. Press F5 or the refresh button. Full Bright works after the reload."

local function readGamma()
  local ok, v = pcall(game.option, "gamma")
  if ok and type(v) == "number" and v == v then return v end
  return nil
end

local function isSentinel(v)
  return type(v) == "number" and math.abs(v - SENTINEL) < 0.0002
end

local function cleanGamma(v)
  if type(v) == "number" and v >= 0 and v <= 1 and not isSentinel(v) then return v end
  return nil
end

local savedGamma = cleanGamma(storage.saved_gamma)
local fullbrightOn = storage.fullbright_on == true

-- The game reads the mod's shader only when the page loads. When this mod is
-- installed, updated or reloaded in a running game, the old shader (or none)
-- stays active until the page is reloaded.
local bootedWithMod = true
do
  local ok, t = pcall(timer.ticks)
  if ok and type(t) == "number" and t > 40 then bootedWithMod = false end
end

local needsReload = false
if bootedWithMod then
  storage.boot_version = mod.version
  pcall(mod.save)
else
  needsReload = storage.boot_version ~= mod.version
end

local function restoreGamma()
  local target = cleanGamma(savedGamma) or DEFAULT_GAMMA
  pcall(game.setOption, "gamma", target)
  return readGamma()
end

local function enableFullbright()
  local v = readGamma()
  if cleanGamma(v) then savedGamma = v end
  if not savedGamma then savedGamma = DEFAULT_GAMMA end
  pcall(game.setOption, "gamma", SENTINEL)
  if not isSentinel(readGamma()) then
    restoreGamma()
    return false
  end
  storage.saved_gamma = savedGamma
  return true
end

-- Fix up the gamma option from an earlier session.
do
  local v = readGamma()
  if fullbrightOn then
    savedGamma = cleanGamma(savedGamma) or cleanGamma(v) or DEFAULT_GAMMA
    storage.saved_gamma = savedGamma
    pcall(game.setOption, "gamma", SENTINEL)
    if not isSentinel(readGamma()) then
      restoreGamma()
      fullbrightOn = false
      storage.fullbright_on = false
    end
  elseif isSentinel(v) then
    restoreGamma()
  end
end

local warned = false
local function warnReload()
  if not needsReload or warned then return end
  warned = true
  chat.print(RELOAD_CHAT)
end

on("world_join", function()
  if needsReload then
    warned = false
    timer.after(1.5, function()
      if needsReload and player.exists() then warnReload() end
    end)
  end
end)

keys.bind({ id="fullbright_toggle", label="Toggle Full Bright", default="g", onPress=function()
  if fullbrightOn then
    local restored = restoreGamma()
    fullbrightOn = false
    storage.fullbright_on = false
    chat.print("Full Bright OFF")
    mod.log("toggle -> false gamma", tostring(restored))
  else
    if enableFullbright() then
      fullbrightOn = true
      storage.fullbright_on = true
      if needsReload then
        chat.print(RELOAD_ON_CHAT)
      else
        chat.print("Full Bright ON")
      end
      mod.log("toggle -> true gamma", tostring(readGamma()))
    else
      fullbrightOn = false
      storage.fullbright_on = false
      chat.print("Full Bright could not turn on")
      mod.log("failed to enable Full Bright, gamma", tostring(readGamma()))
    end
  end
end })

on("unload", function()
  mod.log("unload hook, fullbrightOn", tostring(fullbrightOn), "gamma", tostring(readGamma()))
  if fullbrightOn then
    local restored = restoreGamma()
    mod.log("unload restored gamma", tostring(restored))
  end
  pcall(mod.save)
end)

hud.add("fullbright_badge", function(ctx)
  if not player.exists() then return end
  -- Another mod may have restored a stale gamma value; put it back when Full Bright is off.
  if not fullbrightOn and isSentinel(readGamma()) then
    restoreGamma()
  end
  local y = 50
  if fullbrightOn then
    ctx:text("Full Bright ON", 4, y, "#FFFF55", true)
    y = y + 12
  end
  if needsReload then
    local w = ctx:textWidth(RELOAD_HINT)
    ctx:rect(2, y - 2, w + 6, 12, "#90000000")
    ctx:text(RELOAD_HINT, 5, y, "#FFFF55", false)
  end
end)

if needsReload then
  mod.log("reload needed: mod files load only when the page loads")
  if ui and ui.notify then
    pcall(ui.notify, "Full Bright", RELOAD_NOTIFY)
  end
  if player.exists() then
    warnReload()
  end
end

mod.log("loaded, fullbrightOn", tostring(fullbrightOn), "gamma", tostring(readGamma()), "needsReload", tostring(needsReload))
