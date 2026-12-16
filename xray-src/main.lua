-- name: X-Ray 26.2
-- id: xray262
-- version: 1.2.0
-- author: Glaxyias
-- description: Toggle X-Ray on and off with the X key.

local SENTINEL = 0.00314159
local DEFAULT_GAMMA = 0.5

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
local xrayOn = storage.xray_on == true

local function restoreGamma()
  local target = cleanGamma(savedGamma) or DEFAULT_GAMMA
  pcall(game.setOption, "gamma", target)
  return readGamma()
end

local function enableXray()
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
  if xrayOn then
    savedGamma = cleanGamma(savedGamma) or cleanGamma(v) or DEFAULT_GAMMA
    storage.saved_gamma = savedGamma
    pcall(game.setOption, "gamma", SENTINEL)
    if not isSentinel(readGamma()) then
      restoreGamma()
      xrayOn = false
      storage.xray_on = false
    end
  elseif isSentinel(v) then
    restoreGamma()
  end
end

keys.bind({ id="xray_toggle", label="Toggle X-Ray", default="x", onPress=function()
  if xrayOn then
    local restored = restoreGamma()
    xrayOn = false
    storage.xray_on = false
    chat.print("X-Ray OFF")
    mod.log("toggle -> false gamma", tostring(restored))
  else
    if enableXray() then
      xrayOn = true
      storage.xray_on = true
      chat.print("X-Ray ON")
      mod.log("toggle -> true gamma", tostring(readGamma()))
    else
      xrayOn = false
      storage.xray_on = false
      chat.print("X-Ray could not turn on")
      mod.log("failed to enable X-Ray, gamma", tostring(readGamma()))
    end
  end
end })

on("unload", function()
  mod.log("unload hook, xrayOn", tostring(xrayOn), "gamma", tostring(readGamma()))
  if xrayOn then
    local restored = restoreGamma()
    xrayOn = false
    storage.xray_on = false
    mod.log("unload restored gamma", tostring(restored))
  end
end)

hud.add("xray_badge", function(ctx)
  if xrayOn and player.exists() then
    ctx:text("X-Ray ON", 4, 22, "#55FF55", true)
  end
end)

mod.log("loaded, xrayOn", tostring(xrayOn), "gamma", tostring(readGamma()))
