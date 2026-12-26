local pl = game:GetService("Players")
local replicatedStorage = game:GetService("ReplicatedStorage")

local gui = Instance.new("ScreenGui")
gui.Name = "GlowalGUI"
gui.ResetOnSpawn = false
gui.DisplayMode = Enum.DisplayMode.Custom
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
gui.Parent = (pl.LocalPlayer and pl.LocalPlayer:FindFirstChildOfClass("PlayerGui"))
	or pl.PlayerGui:WaitForChild("PlayerGui") or pl.LocalPlayer.PlayerGui

local function makeCorner(parent, radius)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, radius)
	c.Parent = parent
end

local function makeStroke(parent, color, thickness, transparency)
	local s = Instance.new("UIStroke")
	s.Color = color
	s.Thickness = thickness
	s.Transparency = transparency
	s.Parent = parent
end

-- Top bar
local topBar = Instance.new("Frame")
topBar.Name = "TopBar"
topBar.Size = UDim2.new(0, 420, 0, 56)
topBar.Position = UDim2.new(0.5, -210, 0, 12)
topBar.BackgroundColor3 = Color3.fromRGB(10, 14, 26)
topBar.BorderSizePixel = 0
topBar.Visible = false
topBar.Parent = gui
makeCorner(topBar, 14)
makeStroke(topBar, Color3.fromRGB(60, 160, 255), 1.5, 0.4)

local title = Instance.new("TextLabel")
title.Name = "Title"
title.Size = UDim2.new(1, -100, 1, 0)
title.Position = UDim2.new(0, 16, 0, 0)
title.BackgroundTransparency = 1
title.Font = Enum.Font.Gotham
title.FontSize = Enum.FontSize.Size18
title.TextXAlignment = Enum.TextXAlignment.Left
title.TextColor3 = Color3.fromRGB(160, 210, 255)
title.Text = "  GLOWAL CONTROL"
title.TextStrokeScale = 0.4
title.TextStrokeColor3 = Color3.fromRGB(0, 0, 0)
title.Parent = topBar

local closeBtn = Instance.new("TextButton")
closeBtn.Name = "CloseBtn"
closeBtn.Size = UDim2.new(0, 40, 0, 40)
closeBtn.Position = UDim2.new(1, -46, 0.5, -20)
closeBtn.BackgroundColor3 = Color3.fromRGB(22, 28, 44)
closeBtn.BorderSizePixel = 0
closeBtn.Font = Enum.Font.GothamBold
closeBtn.FontSize = Enum.FontSize.Size20
closeBtn.TextColor3 = Color3.fromRGB(110, 130, 160)
closeBtn.Text = "\u00D7"
closeBtn.Parent = topBar
makeCorner(closeBtn, 10)

-- Grid
local grid = Instance.new("Frame")
grid.Name = "GlowalGrid"
grid.Size = UDim2.new(0, 420, 0, 200)
grid.Position = UDim2.new(0.5, -210, 0, 72)
grid.BackgroundColor3 = Color3.fromRGB(8, 12, 22)
grid.BorderSizePixel = 0
grid.Visible = false
grid.Parent = gui
makeCorner(grid, 14)
makeStroke(grid, Color3.fromRGB(50, 120, 255), 1, 0.55)

local gridPadding = Instance.new("UIPadding")
gridPadding.PaddingTop = UDim.new(0, 14)
gridPadding.PaddingBottom = UDim.new(0, 14)
gridPadding.PaddingLeft = UDim.new(0, 14)
gridPadding.PaddingRight = UDim.new(0, 14)
gridPadding.Parent = grid

local rowList = Instance.new("UIListLayout")
rowList.FillDirection = Enum.FillDirection.Horizontal
rowList.SortOrder = Enum.SortOrder.LayoutOrder
rowList.CellPadding = Dimension.new(8)
rowList.Parent = grid

-- 8 slots in 2 rows of 4
local slotLabels = { "glowal1", "glowal2", "glowal3", "glowal4", "glowal5", "glowal6", "glowal7", "glowal8" }
for i = 1, 8 do
	local slot = Instance.new("TextButton")
	slot.Name = "Glowal" .. i
	slot.LayoutOrder = i
	slot.Size = UDim2.new(0, 92, 0, 80)
	slot.BackgroundColor3 = Color3.fromRGB(18, 24, 42)
	slot.BorderSizePixel = 0
	slot.Font = Enum.Font.GothamBold
	slot.FontSize = Enum.FontSize.Size32
	slot.TextColor3 = Color3.fromRGB(100, 180, 255)
	slot.Text = tostring(i)
	slot.Parent = grid
	makeCorner(slot, 12)
	makeStroke(slot, Color3.fromRGB(40, 90, 180), 1.5, 0.6)

	local label = Instance.new("TextLabel")
	label.Name = "Label"
	label.Size = UDim2.new(1, 0, 0, 18)
	label.Position = UDim2.new(0, 0, 1, -20)
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.Gotham
	label.FontSize = Enum.FontSize.Size12
	label.TextColor3 = Color3.fromRGB(80, 100, 135)
	label.Text = slotLabels[i]
	label.Parent = slot

	-- Click to spawn
	slot.MouseButton1Click:Connect(function()
		local rem = replicatedStorage:WaitForChild("GlowalSystem"):WaitForChild("Remotes"):WaitForChild("RequestSpawnGlowal")
		rem:FireServer(i)
	end)
end

-- Key bar
local keyBar = Instance.new("Frame")
keyBar.Name = "KeyBar"
keyBar.Size = UDim2.new(0, 420, 0, 34)
keyBar.Position = UDim2.new(0.5, -210, 0, 286)
keyBar.BackgroundColor3 = Color3.fromRGB(6, 10, 18)
keyBar.BorderSizePixel = 0
keyBar.Visible = false
keyBar.Parent = gui
makeCorner(keyBar, 10)
makeStroke(keyBar, Color3.fromRGB(40, 80, 160), 1, 0.7)

local keyText = Instance.new("TextLabel")
keyText.Name = "KeyText"
keyText.Size = UDim2.new(1, -16, 1, 0)
keyText.Position = UDim2.new(0, 8, 0, 0)
keyText.BackgroundTransparency = 1
keyText.Font = Enum.Font.Gotham
keyText.FontSize = Enum.FontSize.Size12
keyText.TextColor3 = Color3.fromRGB(70, 90, 125)
keyText.Text = "A B C D = spawn   |   1\u20138 = select + spawn   |   T = toggle   |   X = close"
keyText.Parent = keyBar

-- Toggle button
local toggleBtn = Instance.new("TextButton")
toggleBtn.Name = "ToggleBtn"
toggleBtn.Size = UDim2.new(0, 52, 0, 52)
toggleBtn.Position = UDim2.new(1, -68, 0.5, -26)
toggleBtn.BackgroundColor3 = Color3.fromRGB(10, 14, 26)
toggleBtn.BorderSizePixel = 0
toggleBtn.Font = Enum.Font.GothamBold
toggleBtn.FontSize = Enum.FontSize.Size28
toggleBtn.TextColor3 = Color3.fromRGB(80, 180, 255)
toggleBtn.Text = "\u26A1"
toggleBtn.Parent = gui
makeCorner(toggleBtn, 14)
makeStroke(toggleBtn, Color3.fromRGB(60, 160, 255), 2, 0.3)

-- Glow effect behind toggle
local glowFrame = Instance.new("Frame")
glowFrame.Name = "ToggleGlow"
glowFrame.Size = UDim2.new(0, 56, 0, 56)
glowFrame.Position = UDim2.new(1, -70, 0.5, -28)
glowFrame.BackgroundColor3 = Color3.fromRGB(40, 100, 220)
glowFrame.BackgroundTransparency = 0.85
glowFrame.BorderSizePixel = 0
glowFrame.Parent = gui
makeCorner(glowFrame, 16)

-- Client logic
local clientScript = Instance.new("LocalScript")
clientScript.Name = "GlowalClientLogic"
clientScript.Source = [[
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

	userInput.InputBegan:Connect(function(input, gameProcessed)
		if gameProcessed then return end
		local key = input.KeyCode

		if key == Enum.KeyCode.T then
			setUI(not isOpen)
			return
		end

		if key == Enum.KeyCode.X then
			setUI(false)
			return
		end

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
]]
clientScript.Parent = gui

return gui:GetFullName()
