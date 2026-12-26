local gui = script.Parent
local pl = game:GetService("Players")
local userInput = game:GetService("UserInputService")
local replicatedStorage = game:GetService("ReplicatedStorage")
local spawnReq = replicatedStorage:WaitForChild("GlowalSystem"):WaitForChild("Remotes"):WaitForChild("RequestSpawnGlowal")

local topBar = gui:WaitForChild("TopBar")
local grid = gui:WaitForChild("GlowalGrid")
local keyBar = gui:WaitForChild("KeyBar")
local toggleBtn = gui:WaitForChild("ToggleBtn")
local closeBtn = topBar:WaitForChild("CloseBtn")

local isOpen = false

local function setUI(open)
	isOpen = open
	topBar.Visible = open
	grid.Visible = open
	keyBar.Visible = open
	toggleBtn.Text = open and "\u2715" or "\u26A1"
end

toggleBtn.MouseButton1Click:Connect(function()
	setUI(not isOpen)
end)

closeBtn.MouseButton1Click:Connect(function()
	setUI(false)
end)

-- Hotkeys
userInput.InputBegan:Connect(function(input, gameProcessed)
	if gameProcessed then return end

	local key = input.KeyCode

	-- T = toggle panel
	if key == Enum.KeyCode.T then
		setUI(not isOpen)
		return
	end

	-- X = close panel
	if key == Enum.KeyCode.X then
		setUI(false)
		return
	end

	-- A B C D = spawn glowal 1 2 3 4
	local spawnKeys = {
		[Enum.KeyCode.A] = 1,
		[Enum.KeyCode.B] = 2,
		[Enum.KeyCode.C] = 3,
		[Enum.KeyCode.D] = 4,
	}
	if spawnKeys[key] then
		spawnReq:FireServer(spawnKeys[key])
		return
	end

	-- 1-8 = spawn glowal 1-8
	local numKeys = {
		[Enum.KeyCode.One] = 1, [Enum.KeyCode.Two] = 2,
		[Enum.KeyCode.Three] = 3, [Enum.KeyCode.Four] = 4,
		[Enum.KeyCode.Five] = 5, [Enum.KeyCode.Six] = 6,
		[Enum.KeyCode.Seven] = 7, [Enum.KeyCode.Eight] = 8,
	}
	if numKeys[key] then
		spawnReq:FireServer(numKeys[key])
		return
	end
end)
