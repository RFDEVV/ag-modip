-- ServerScriptService.GlowalSystem.GlowalSpawnerServer
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")

local folder = ReplicatedStorage:WaitForChild("GlowalSystem")
local remotes = folder:WaitForChild("Remotes")
local spawnReq = remotes:WaitForChild("RequestSpawnGlowal")
local spawnDone = remotes:WaitForChild("GlowalSpawned")

local MAX_GLOWALS = 3
local activeGlowals = {}
local glowalContainer = workspace:FindFirstChild("ActiveGlowals") or Instance.new("Model")
glowalContainer.Name = "ActiveGlowals"
if not glowalContainer.Parent then glowalContainer.Parent = workspace end

local function findFirstMeshPart(model)
	for _, d in ipairs(model:GetDescendants()) do
		if d:IsA("MeshPart") then
			return d
		end
	end
	return nil
end

local function addSmokeEffect(part)
	local emitter = Instance.new("ParticleEmitter")
	emitter.Name = "SpawnSmoke"
	emitter.Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, Color3.fromRGB(180, 220, 255)),
		ColorSequenceKeypoint.new(0.5, Color3.fromRGB(100, 160, 255)),
		ColorSequenceKeypoint.new(1, Color3.fromRGB(30, 30, 60)),
	})
	emitter.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.2),
		NumberSequenceKeypoint.new(0.5, 1.2),
		NumberSequenceKeypoint.new(1, 2.5),
	})
	emitter.Lifetime = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.5),
		NumberSequenceKeypoint.new(1, 3.5),
	})
	emitter.Rate = 40
	emitter.Speed = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 2),
		NumberSequenceKeypoint.new(1, 6),
	})
	emitter.SpreadAngle = Vector2.new(120, 120)
	emitter.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.1),
		NumberSequenceKeypoint.new(1, 0.95),
	})
	emitter.Acceleration = Vector3.new(0, 3, 0)
	emitter.Parent = part
	task.delay(3.5, function()
		if emitter and emitter.Parent then emitter:Destroy() end
	end)
end

local function addNeonGlow(part)
	local neon = Instance.new("PointLight")
	neon.Brightness = 3
	neon.Range = 12
	neon.Color = Color3.fromRGB(80, 180, 255)
	neon.Parent = part
	task.delay(4, function()
		if neon and neon.Parent then
			local fade = TweenService:Create(neon, TweenInfo.new(2.5, Enum.EasingStyle.Sine), {Brightness = 0.6, Range = 6})
			fade:Play()
			fade.Completed:Wait()
			if neon and neon.Parent then
				local destroy = TweenService:Create(neon, TweenInfo.new(0.1), {Brightness = 0})
				destroy:Play()
				destroy.Completed:Wait()
				if neon and neon.Parent then neon:Destroy() end
			end
		end
	end)
end

local function fadeOutGlowal(clone)
	local part = findFirstMeshPart(clone)
	if part then
		local fade = TweenService:Create(part, TweenInfo.new(0.4, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {Transparency = 1})
		fade:Play()
		fade.Completed:Wait()
		task.delay(0, function()
			if clone and clone.Parent then clone:Destroy() end
		end)
	end
end

local function spawnGlowal(index, player)
	local sourceModel = workspace:FindFirstChild("glowal" .. index)
	if not sourceModel then
		warn("[Glowal] glowal" .. index .. " not found in workspace")
		return false
	end

	local clone = sourceModel:Clone()
	clone.Name = "ActiveGlowal_" .. index
	clone.Parent = nil

	-- Scale to ~7.5 studs tall (1.5x of standard 5-stud avatar)
	local part = findFirstMeshPart(clone)
	if part and part.Size.Y > 0.01 then
		local targetH = 7.5
		local scale = targetH / part.Size.Y
		for _, d in ipairs(clone:GetDescendants()) do
			if d:IsA("BasePart") then
				d.Size = d.Size * scale
			end
		end
	end

	-- Position: 12 studs in front of player, facing the player (concave side toward player)
	local char = player.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if hrp then
		local spawnPos = hrp.Position + hrp.CFrame.LookVector * 12
		local lookCF = CFrame.lookAt(spawnPos, hrp.Position)
		clone:PivotTo(lookCF)
	else
		clone:PivotTo(CFrame.new(0, 200, 0))
	end

	clone.Parent = glowalContainer

	-- Neon material on all MeshParts
	for _, d in ipairs(clone:GetDescendants()) do
		if d:IsA("MeshPart") then
			d.Material = Enum.Material.Neon
			d.Color = Color3.fromRGB(60, 160, 255)
			d.CastShadow = false
		end
	end

	-- Smoke burst on spawn
	local smokePart = findFirstMeshPart(clone)
	if smokePart then
		addSmokeEffect(smokePart)
		addNeonGlow(smokePart)
		-- Fade-in
		local fadeIn = TweenService:Create(smokePart, TweenInfo.new(0.8, Enum.EasingStyle.Sine, Enum.EasingDirection.Out), {Transparency = 0})
		smokePart.Transparency = 0.8
		fadeIn:Play()
	end

	table.insert(activeGlowals, clone)

	-- FIFO: destroy oldest if over limit
	while #activeGlowals > MAX_GLOWALS do
		local oldest = table.remove(activeGlowals, 1)
		if oldest then
			fadeOutGlowal(oldest)
		end
	end

	spawnDone:FireAllClients(index, clone:GetFullName())
	return true
end

spawnReq.OnServerEvent:Connect(function(player, index)
	if typeof(index) ~= "number" or index < 1 or index > 8 then return end
	spawnGlowal(index, player)
end)
