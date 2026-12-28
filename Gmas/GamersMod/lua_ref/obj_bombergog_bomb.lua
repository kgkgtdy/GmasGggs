if not DrGBase then return end -- return if DrGBase isn't installed
ENT.Base = "proj_drg_default"
ENT.IsDrGGrenade = true

-- Misc --
ENT.PrintName = "Toxic"
ENT.Category = "Atlas"
ENT.Models = {"models/combine_helicopter/helicopter_bomb01.mdl"}
ENT.Spawnable = false

-- Physics --
ENT.Physgun = true
ENT.Gravgun = false
ENT.Gravity = false


if SERVER then
  AddCSLuaFile()


	function ENT:CustomInitialize()
 

		self.Position = self:GetPos()
	 	self:SetCollisionGroup( COLLISION_GROUP_DEBRIS )
 
		//print(self:GetOwner(), self:GetOwner():IsNextBot())
		
		if IsValid(self:GetOwner()) and self:GetOwner():IsNextBot() then
			self.owner = self:GetOwner():GetClass()
			self.Faction = self:GetOwner().Factions[1]
			self.OwnerFact = self:GetOwner().Factions[1]
		end

		constraint.NoCollide(self,self:GetOwner(),0,0) 	
 
		self:EmitSound("SKIBIDI_1/throw.wav", 90, 140, 1) 
		self.WeaponTrail = ents.Create("info_particle_system")
		self.WeaponTrail:SetKeyValue("effect_name","DRG_SKIBIDI_HELIBOMB_TRAIL5")
		self.WeaponTrail:SetPos(self:GetPos())
 
		self.WeaponTrail:SetParent(self)
		self.WeaponTrail:Spawn()
		self.WeaponTrail:Activate()
		self.WeaponTrail:Fire("Start","",0)	

		self:SetNoDraw(true)

		self.TargetCrab = ents.Create("prop_dynamic")
		self.TargetCrab:SetAngles(self:GetAngles())
		self.TargetCrab:SetModel("models/googoogaga_plane_bomb.mdl")
		self.TargetCrab:SetPos(self:GetPos()+self:OBBCenter())
		self.TargetCrab:SetAngles(self:GetOwner():GetAngles())
		self.TargetCrab:SetParent(self)
		self.TargetCrab:Spawn()
 


		self.NextFAKE = 0

		self.AfterDeathEnt = nil	
		self.AfterDeath = {}

		self.HitSomething = false
	 
		self.FinalPos = nil

		self.AmountOfAfterDeathENTS = 1
 
 		self.CritDMG = false 
		

		self.DmgOuter = 13700
		self.OuterRadius = 300
 
		self.IsRadiusDMG = true
		
		self.Owner = self:GetOwner()
 
 
		local phys = self:GetPhysicsObject()
		if IsValid(phys) then
			phys:Wake()		 
			phys:EnableGravity(true)
			phys:SetMass(124500)	
			phys:EnableDrag(true)
			phys:SetAngleDragCoefficient( 1 )
			phys:SetDragCoefficient(1110)
			phys:SetBuoyancyRatio( 4000 )
		end
			
 
 
		timer.Simple(8, function()
			if IsValid(self) then
				self:Remove()
			end
		end)

		self.InkEmissionDelay = 0

	end		
	
 
	function ENT:CustomThink()
 

	end
 
	 				
	function ENT:EatableENTSizeChecker(EatAble)
		if IsValid(EatAble) then
			self.enemy_BoxMin, self.enemy_BoxMax = EatAble:OBBMins(), EatAble:OBBMaxs()				
			self.enemy_SizeX = (math.abs(self.enemy_BoxMin.x)+math.abs(self.enemy_BoxMax.x))
			self.enemy_SizeY = (math.abs(self.enemy_BoxMin.y)+math.abs(self.enemy_BoxMax.y))
			self.enemy_SizeZ = (math.abs(self.enemy_BoxMin.z)+math.abs(self.enemy_BoxMax.z))		 
	 
			return self.enemy_SizeZ
		end
	end

 

 

function ENT:MyCustomExplosion(Radius, DMG, IsRadiusDMG, pos, isburn, ispoison)
		
	ParticleEffect("DRG_BIG_GOOGOO_LAND", self:GetPos(), self:GetAngles(), nil)
	self:EmitSound("googooplane/call_down_impact"..math.random(1, 2)..".wav", 150, 100, 1)

	local	function ConditionForDmg5(ent,selfFactions, selfe)
		if IsValid(selfe) then
			if ent:IsNPC() or ent:IsNextBot() or ent:IsPlayer() then
			return 
			IsValid(ent) and 
			ent:GetClass() != "obj_vj_bullseye" and 
			ent != selfe && 
			((  selfe:GetRelationship(ent) != 3) or ((ent:IsNPC() || (ent:IsNextBot() and (ent.Factions == nil or (ent.Factions != nil and ent.Factions[1] != selfFactions)) ) || ent:GetClass() == "prop_physics" || (ent:IsPlayer() and GetConVarNumber("ai_ignoreplayers") == 0 ) ) ))
		end
	end	
	end


	local enemies = ents.FindInSphere( self:GetPos(), 500 )
	for M=1, #enemies do
		 
		if self.Owner:IsHostile(enemies[M]) != false then	
			enemies[M]:TakeDamage(55555)			
		end	 
 
	end	
	self:Remove()


end	

 
 
 

	function ENT:OnContact(ent)
		 
		self:StopParticles()
		 
	 
		if IsValid(self) and CurTime()>self.InkEmissionDelay then
			self.InkEmissionDelay = CurTime()+0.5
			 
			 
			// 
			

			timer.Simple(.1, function()
				if IsValid(self) then
					self:MyCustomExplosion(self.OuterRadius, self.DmgOuter, true, self:GetPos(), true, true, 5)	
				end
			end)

		 
		 
		end
	 	 

		//self:Remove()
	end	

 
	SafeRemoveEntityDelayed(self,3.1)		
 
	
	
end
