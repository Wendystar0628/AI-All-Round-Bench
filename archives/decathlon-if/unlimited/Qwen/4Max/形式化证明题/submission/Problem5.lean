import Mathlib.NumberTheory.Divisors
import Mathlib.Data.Nat.Squarefree
import Mathlib.RingTheory.UniqueFactorizationDomain.Nat
import Mathlib.RingTheory.ZMod.UnitsCyclic
import Mathlib.GroupTheory.OrderOfElement
import Mathlib.GroupTheory.SpecificGroups.Cyclic
import Mathlib.Algebra.Field.GeomSum
import Mathlib.Data.ZMod.Basic
import Mathlib.Algebra.Polynomial.Roots
import Mathlib.Algebra.Polynomial.BigOperators
import Mathlib.Tactic

open Finset Nat Polynomial

lemma two_ne_zero_zmod (p : ℕ) [Fact p.Prime] (hp2 : 2 < p) : (2 : ZMod p) ≠ 0 := by
  intro h
  have h' : ((2 : ℕ) : ZMod p) = 0 := by simpa using h
  rw [ZMod.natCast_eq_zero_iff] at h'
  have := Nat.le_of_dvd (by norm_num) h'
  omega

lemma neg_one_ne_one_zmod (p : ℕ) [Fact p.Prime] (hp2 : 2 < p) : (-1 : ZMod p) ≠ 1 := by
  intro h
  have h2 : (2 : ZMod p) = 0 := by
    have := congrArg (fun z => z + 1) h
    simp at this
    rw [← one_add_one_eq_two]
    exact this.symm
  exact two_ne_zero_zmod p hp2 h2

-- Geometric sum over a root of unity of exact order `r`.
lemma sum_zeta_pow (p r : ℕ) [Fact p.Prime] (ζ : ZMod p) (horder : orderOf ζ = r) (j : ℕ) :
    ∑ t ∈ range r, ζ ^ (t * j) = if r ∣ j then (r : ZMod p) else 0 := by
  have hζr : ζ ^ r = 1 := by rw [← horder, pow_orderOf_eq_one]
  have hpow : ∀ t, ζ ^ (t * j) = (ζ ^ j) ^ t := fun t => by rw [mul_comm, pow_mul]
  simp only [hpow]
  by_cases hj : r ∣ j
  · have hζj : ζ ^ j = 1 := by rw [← orderOf_dvd_iff_pow_eq_one, horder]; exact hj
    simp [hζj, hj]
  · have hζj : ζ ^ j ≠ 1 := by
      intro h
      have := (orderOf_dvd_iff_pow_eq_one).mpr h
      rw [horder] at this
      exact hj this
    have hsum : ∑ t ∈ range r, (ζ ^ j) ^ t = ((ζ ^ j) ^ r - 1) / (ζ ^ j - 1) := by
      rw [geom_sum_eq hζj]
    rw [hsum]
    have : (ζ ^ j) ^ r = 1 := by rw [← pow_mul, mul_comm, pow_mul, hζr, one_pow]
    rw [this, sub_self, zero_div]
    simp [hj]

-- Number of divisors of a squarefree number.
lemma card_divisors_sq (n : ℕ) (hs : Squarefree n) (hn : 0 < n) :
    n.divisors.card = 2 ^ n.primeFactors.card := by
  have h1 := Nat.sum_divisors_filter_squarefree hn.ne' (f := fun _ => (1 : ℕ))
  rw [Nat.divisors_filter_squarefree_of_squarefree hs] at h1
  simp only [sum_const, nsmul_one] at h1
  have hpf : (UniqueFactorizationMonoid.normalizedFactors n).toFinset = n.primeFactors := by
    rw [Nat.factors_eq, Nat.primeFactors]
    rfl
  rw [hpf, card_powerset] at h1
  exact h1

-- Number of subsets containing a fixed element.
lemma card_subsets_containing (s : Finset ℕ) (a : ℕ) (ha : a ∈ s) :
    (s.powerset.filter (fun t => a ∈ t)).card = 2 ^ (s.card - 1) := by
  have hbij : (s.powerset.filter (fun t => a ∈ t)).card = (s.erase a).powerset.card := by
    apply Finset.card_bij (fun t _ => t.erase a)
    · intro t ht
      rw [mem_filter, mem_powerset] at ht
      exact mem_powerset.mpr (by
        intro x hx
        rw [mem_erase] at hx ⊢
        exact ⟨hx.1, ht.1 hx.2⟩)
    · intro t1 ht1 t2 ht2 h
      rw [mem_filter] at ht1 ht2
      have : insert a (t1.erase a) = insert a (t2.erase a) := by rw [h]
      simpa [Finset.insert_erase ht1.2, Finset.insert_erase ht2.2] using this
    · intro t ht
      rw [mem_powerset] at ht
      use insert a t
      rw [mem_filter, mem_powerset]
      refine ⟨⟨?_, mem_insert_self a t⟩, ?_⟩
      · intro x hx
        rw [mem_insert] at hx
        rcases hx with rfl | hx
        · exact ha
        · exact Finset.mem_of_mem_erase (ht hx)
      · have hat : a ∉ t := by
          intro h
          have := ht h
          simp only [mem_erase] at this
          exact this.1 rfl
        rw [Finset.erase_insert hat]
  rw [hbij, card_powerset, card_erase_of_mem ha]

-- Product of numbers each congruent to 1.
lemma prod_modEq_one (s : Finset ℕ) (r : ℕ) (h : ∀ q ∈ s, Nat.ModEq r q 1) :
    Nat.ModEq r (∏ q ∈ s, q) 1 := by
  classical
  induction s using Finset.induction_on with
  | empty => simp [Nat.ModEq]
  | insert a s has ih =>
    rw [Finset.prod_insert has]
    have ha : Nat.ModEq r a 1 := h a (mem_insert_self a s)
    have hs : Nat.ModEq r (∏ q ∈ s, q) 1 := ih (fun q hq => h q (mem_insert.mpr (Or.inr hq)))
    have := Nat.ModEq.mul ha hs
    simpa [Nat.ModEq] using this

-- One descent step for the Fermat-prime argument.
lemma descent_step (n r p e : ℕ) [Fact p.Prime] [Fact r.Prime] (hp2 : 2 < p) (hr2 : 2 < r)
    (hs : Squarefree n) (hn : 0 < n)
    (hmaster : ∀ c : ZMod r → ZMod p, ∑ d ∈ n.divisors, c (d : ZMod r) =
      (2 ^ n.primeFactors.card : ZMod p) * c 1)
    (he : 0 < e)
    (hq : ∀ q ∈ n.primeFactors, (q : ZMod r) ^ e = 1 ∨ (q : ZMod r) ^ e = -1) :
    ∀ q ∈ n.primeFactors, (q : ZMod r) ^ e = 1 := by
  classical
  have hneg : (-1 : ZMod r) ≠ 1 := neg_one_ne_one_zmod r hr2
  let c : ZMod r → ZMod p := fun x => if x ^ e = 1 then 1 else -1
  have hc1 : c 1 = 1 := by simp [c]
  have hc1' : ∀ z : ZMod r, z ^ e = 1 → c z = 1 := by
    intro z hz; simp [c, hz]
  have hcn1 : ∀ z : ZMod r, z ^ e = -1 → c z = -1 := by
    intro z hz; simp only [c, hz]; exact if_neg hneg
  have hcmul : ∀ x y : ZMod r, (x ^ e = 1 ∨ x ^ e = -1) → (y ^ e = 1 ∨ y ^ e = -1) →
      c (x * y) = c x * c y := by
    intro x y hx hy
    have hxy : (x * y) ^ e = x ^ e * y ^ e := mul_pow _ _ _
    rcases hx with hx | hx <;> rcases hy with hy | hy
    · have h : (x * y) ^ e = 1 := by rw [hxy, hx, hy]; ring
      rw [hc1' x hx, hc1' y hy, hc1' (x * y) h]; ring
    · have h : (x * y) ^ e = -1 := by rw [hxy, hx, hy]; ring
      rw [hc1' x hx, hcn1 y hy, hcn1 (x * y) h]; ring
    · have h : (x * y) ^ e = -1 := by rw [hxy, hx, hy]; ring
      rw [hcn1 x hx, hc1' y hy, hcn1 (x * y) h]; ring
    · have h : (x * y) ^ e = 1 := by rw [hxy, hx, hy]; ring
      rw [hcn1 x hx, hcn1 y hy, hc1' (x * y) h]; ring
  have hpm : ∀ S : Finset ℕ, (∀ q ∈ S, q ∈ n.primeFactors) →
      (∏ q ∈ S, (q : ZMod r) ^ e) = 1 ∨ (∏ q ∈ S, (q : ZMod r) ^ e) = -1 := by
    intro S
    induction S using Finset.induction_on with
    | empty => intro; simp
    | insert a s has ih =>
      intro hS
      have haS := hS a (mem_insert_self a s)
      have hsS : ∀ q ∈ s, q ∈ n.primeFactors := fun q hq => hS q (mem_insert.mpr (Or.inr hq))
      rw [Finset.prod_insert has]
      rcases hq a haS with ha | ha <;> rcases ih hsS with hs | hs <;> simp [ha, hs]
  have hcS : ∀ S : Finset ℕ, (∀ q ∈ S, q ∈ n.primeFactors) →
      c ((∏ q ∈ S, q : ℕ) : ZMod r) = ∏ q ∈ S, c (q : ZMod r) := by
    intro S
    induction S using Finset.induction_on with
    | empty => intro; simp [hc1]
    | insert a s has ih =>
      intro hS
      have haS := hS a (mem_insert_self a s)
      have hsS : ∀ q ∈ s, q ∈ n.primeFactors := fun q hq => hS q (mem_insert.mpr (Or.inr hq))
      have hcast : (∏ q ∈ insert a s, q) = a * ∏ q ∈ s, q := by rw [Finset.prod_insert has]
      rw [hcast, Nat.cast_mul]
      have hae : (a : ZMod r) ^ e = 1 ∨ (a : ZMod r) ^ e = -1 := hq a haS
      have hse : ((∏ q ∈ s, q : ℕ) : ZMod r) ^ e = 1 ∨ ((∏ q ∈ s, q : ℕ) : ZMod r) ^ e = -1 := by
        have h := hpm s hsS
        have heq : ((∏ q ∈ s, q : ℕ) : ZMod r) ^ e = ∏ q ∈ s, (q : ZMod r) ^ e := by
          rw [Nat.cast_prod, ← Finset.prod_pow]
        rw [heq]; exact h
      rw [hcmul (a : ZMod r) ((∏ q ∈ s, q : ℕ) : ZMod r) hae hse, ih hsS]
      rw [Finset.prod_insert has]
  have hexp : ∑ d ∈ n.divisors, c (d : ZMod r) =
      ∏ q ∈ n.primeFactors, (1 + c (q : ZMod r)) := by
    have h1 : ∑ d ∈ n.divisors, c (d : ZMod r) =
        ∑ S ∈ (UniqueFactorizationMonoid.normalizedFactors n).toFinset.powerset,
          c ((S.val.prod : ℕ) : ZMod r) := by
      rw [← Nat.divisors_filter_squarefree_of_squarefree hs,
        Nat.sum_divisors_filter_squarefree hn.ne']
    have hpf : (UniqueFactorizationMonoid.normalizedFactors n).toFinset = n.primeFactors := by
      rw [Nat.factors_eq, Nat.primeFactors]
      rfl
    rw [h1, hpf]
    have h2 : ∑ S ∈ n.primeFactors.powerset, c ((S.val.prod : ℕ) : ZMod r) =
        ∑ S ∈ n.primeFactors.powerset, ∏ q ∈ S, c (q : ZMod r) := by
      apply Finset.sum_congr rfl; intro S hS
      rw [mem_powerset] at hS
      have := hcS S (fun q hq => hS hq)
      simpa using this
    rw [h2, ← Finset.prod_add_one]
    apply Finset.prod_congr rfl; intro q _; ring
  have hprod : ∏ q ∈ n.primeFactors, (1 + c (q : ZMod r)) =
      (2 ^ n.primeFactors.card : ZMod p) := by
    rw [← hexp, hmaster, hc1]
    ring
  by_contra h
  push Not at h
  obtain ⟨q, hqn, hne⟩ := h
  have hcq : c (q : ZMod r) = -1 := by
    rcases hq q hqn with h1 | h1
    · exact absurd h1 hne
    · simp only [c, h1]; exact if_neg hneg
  have hzero : ∏ q ∈ n.primeFactors, (1 + c (q : ZMod r)) = 0 := by
    apply Finset.prod_eq_zero hqn
    simp [hcq]
  rw [hzero] at hprod
  exact pow_ne_zero _ (two_ne_zero_zmod p hp2) hprod.symm

theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  classical
  haveI : Fact p.Prime := ⟨hp⟩
  haveI : Fact r.Prime := ⟨hr⟩
  have hr3 : 1 < r := hr.one_lt
  have hr3' : 2 < r := by
    rw [hf]
    have h1 : 1 ≤ 2 ^ m := Nat.one_le_pow _ _ (by norm_num)
    have h2 : 2 ^ 1 ≤ 2 ^ (2 ^ m) := Nat.pow_le_pow_right (by norm_num) h1
    omega
  have hrp : r ∣ p - 1 := by
    have h := hpr
    rw [Nat.ModEq] at h
    have h1 : 1 % r = 1 := Nat.mod_eq_of_lt hr3
    rw [h1] at h
    have := Nat.mod_add_div p r
    rw [h] at this
    exact ⟨p / r, by omega⟩
  have hp2 : 2 < p := by
    by_contra h
    have hp2' : p = 2 := by have := hp.two_le; omega
    have := hpr
    rw [hp2', Nat.ModEq] at this
    have h2 : 2 % r = 2 := Nat.mod_eq_of_lt hr3'
    have h1 : 1 % r = 1 := Nat.mod_eq_of_lt hr3
    omega
  have hp1pos : 0 < p - 1 := by omega
  have hrle : r ≤ p - 1 := Nat.le_of_dvd hp1pos hrp
  have hk0 : (p - 1) / r ≠ 0 := Nat.ne_of_gt (Nat.div_pos hrle hr.pos)
  obtain ⟨g, hg⟩ := IsCyclic.exists_generator (α := (ZMod p)ˣ)
  have hgo : orderOf g = p - 1 := by
    rw [orderOf_eq_card_of_forall_mem_zpowers hg, Nat.card_eq_fintype_card, Fintype.card_units,
      ZMod.card]
  let u : (ZMod p)ˣ := g ^ ((p - 1) / r)
  have huo : orderOf u = r := by
    have hdvd : (p - 1) / r ∣ orderOf g := by rw [hgo]; exact Nat.div_dvd_of_dvd hrp
    rw [orderOf_pow_of_dvd hk0 hdvd, hgo]
    apply Nat.div_eq_of_eq_mul_left (Nat.pos_of_ne_zero hk0)
    exact (Nat.mul_div_cancel' hrp).symm
  let ζ : ZMod p := (u : ZMod p)
  have hζorder : orderOf ζ = r := by
    show orderOf (u : ZMod p) = r
    rw [orderOf_units]
    exact huo
  have hζr : ζ ^ r = 1 := by rw [← hζorder, pow_orderOf_eq_one]
  -- Reduce the integer divisibility hypothesis to an identity over `ZMod p`.
  have hmod : ∀ x : ZMod p, ∑ d ∈ n.divisors, x ^ d = (n.divisors.card : ZMod p) * x := by
    intro x
    have hdiv := ha (x.val : ℤ)
    have hp_dvd : (p : ℤ) ∣ (∑ d ∈ n.divisors, (x.val : ℤ) ^ d) -
        (n.divisors.card : ℤ) * (x.val : ℤ) := dvd_trans (by exact_mod_cast hpn) hdiv
    have hz := (ZMod.intCast_zmod_eq_zero_iff_dvd _ p).mpr hp_dvd
    simp only [Int.cast_sub, Int.cast_sum, Int.cast_mul, Int.cast_natCast, Int.cast_pow] at hz
    have hx : (x.val : ZMod p) = x := ZMod.natCast_zmod_val x
    rw [hx] at hz
    exact sub_eq_zero.mp hz
  let M : ℕ → ZMod p := fun j => ((n.divisors.filter (· % r = j)).card : ZMod p)
  let k : ZMod p := (n.divisors.card : ZMod p)
  have hcard : n.divisors.card = 2 ^ n.primeFactors.card := card_divisors_sq n hs hn
  -- For each power of ζ, group the divisor sum by residue mod r.
  have hgroup : ∀ t ∈ range r, ∑ j ∈ range r, M j * ζ ^ (t * j) = k * ζ ^ t := by
    intro t ht
    have hxt := hmod (ζ ^ t)
    have hrewrite : ∑ d ∈ n.divisors, (ζ ^ t) ^ d = ∑ j ∈ range r, M j * ζ ^ (t * j) := by
      have hred : ∀ d, (ζ ^ t) ^ d = ζ ^ (t * (d % r)) := by
        intro d
        rw [← pow_mul]
        have hd : t * d = t * (d % r) + r * (t * (d / r)) := by
          conv_lhs => rw [← Nat.mod_add_div d r]
          ring
        rw [hd, pow_add]
        have : ζ ^ (r * (t * (d / r))) = 1 := by rw [pow_mul, hζr, one_pow]
        rw [this, mul_one]
      have hfib : ∑ d ∈ n.divisors, ζ ^ (t * (d % r)) =
          ∑ j ∈ range r, ∑ d ∈ n.divisors.filter (· % r = j), ζ ^ (t * (d % r)) := by
        rw [← Finset.sum_fiberwise_of_maps_to
          (fun d hd => mem_range.mpr (Nat.mod_lt _ hr.pos))]
      calc ∑ d ∈ n.divisors, (ζ ^ t) ^ d
          = ∑ d ∈ n.divisors, ζ ^ (t * (d % r)) := by
            apply sum_congr rfl; intro d _; exact hred d
        _ = ∑ j ∈ range r, ∑ d ∈ n.divisors.filter (· % r = j), ζ ^ (t * (d % r)) := hfib
        _ = ∑ j ∈ range r, M j * ζ ^ (t * j) := by
            apply sum_congr rfl; intro j hj
            have hconst : ∑ d ∈ n.divisors.filter (· % r = j), ζ ^ (t * (d % r)) =
                ∑ d ∈ n.divisors.filter (· % r = j), ζ ^ (t * j) := by
              apply sum_congr rfl; intro d hd
              rw [mem_filter] at hd; rw [hd.2]
            rw [hconst, sum_const, nsmul_eq_mul]
    rw [hrewrite] at hxt
    exact hxt
  -- A polynomial of degree < r with r distinct roots must be zero.
  have hN : ∀ i ∈ range r, M i = if i = 1 then k else 0 := by
    let P : (ZMod p)[X] := ∑ j ∈ range r, C (M j) * X ^ j - C k * X
    have hPeval : ∀ t ∈ range r, P.eval (ζ ^ t) = 0 := by
      intro t ht
      have h := hgroup t ht
      have heval : P.eval (ζ ^ t) = ∑ j ∈ range r, M j * (ζ ^ t) ^ j - k * ζ ^ t := by
        simp only [P, eval_sub, eval_finsetSum, eval_mul, eval_C, eval_X, eval_pow]
      rw [heval]
      have hp : ∑ j ∈ range r, M j * (ζ ^ t) ^ j = ∑ j ∈ range r, M j * ζ ^ (t * j) := by
        apply sum_congr rfl; intro j _; rw [pow_mul]
      rw [hp]
      exact sub_eq_zero.mpr h
    have hdeg : P.natDegree ≤ r - 1 := by
      have hdeg1 : (∑ j ∈ range r, C (M j) * X ^ j).natDegree ≤ r - 1 := by
        apply Polynomial.natDegree_sum_le_of_forall_le
        intro j hj
        calc (C (M j) * X ^ j).natDegree ≤ j := Polynomial.natDegree_C_mul_X_pow_le _ _
          _ ≤ r - 1 := by have := mem_range.mp hj; omega
      have hdeg2 : (C k * X).natDegree ≤ r - 1 := by
        calc (C k * X).natDegree ≤ 1 := by
              simpa using Polynomial.natDegree_C_mul_X_pow_le k 1
          _ ≤ r - 1 := by omega
      calc P.natDegree ≤ max (∑ j ∈ range r, C (M j) * X ^ j).natDegree (C k * X).natDegree :=
            Polynomial.natDegree_sub_le _ _
        _ ≤ r - 1 := max_le hdeg1 hdeg2
    have hP0 : P = 0 := by
      by_contra hP
      have hinj : Set.InjOn (fun t => ζ ^ t) (range r : Set ℕ) := by
        intro t1 ht1 t2 ht2 h
        have h1 : t1 < r := mem_range.mp ht1
        have h2 : t2 < r := mem_range.mp ht2
        have hu : u ^ t1 = u ^ t2 := Units.ext (by simpa [ζ] using h)
        have hm : t1 ≡ t2 [MOD orderOf u] := (pow_eq_pow_iff_modEq (x := u)).mp hu
        rw [huo] at hm
        have hm' : t1 % r = t2 % r := hm
        have h1' : t1 % r = t1 := Nat.mod_eq_of_lt h1
        have h2' : t2 % r = t2 := Nat.mod_eq_of_lt h2
        omega
      let S := (range r).image (fun t => ζ ^ t)
      have hScard : S.card = r := by
        rw [Finset.card_image_of_injOn hinj]
        simp
      have hSroots : S ⊆ P.roots.toFinset := by
        intro x hx
        rw [mem_image] at hx
        obtain ⟨t, ht, rfl⟩ := hx
        rw [Multiset.mem_toFinset, Polynomial.mem_roots hP]
        exact hPeval t ht
      have hcard' : r ≤ P.roots.card := by
        calc r = S.card := hScard.symm
          _ ≤ P.roots.toFinset.card := Finset.card_le_card hSroots
          _ ≤ P.roots.card := Multiset.toFinset_card_le _
      have := Polynomial.card_roots' P
      omega
    intro i hi
    have hcoeff := congrArg (fun Q : (ZMod p)[X] => Q.coeff i) hP0
    simp [P] at hcoeff
    have hi' : i < r := mem_range.mp hi
    simp only [hi', ite_true, coeff_X] at hcoeff
    by_cases hi1 : i = 1
    · simp [hi1] at hcoeff ⊢
      exact sub_eq_zero.mp hcoeff
    · have hi1' : ¬(1 = i) := fun h => hi1 h.symm
      have hite0 : (if 1 = i then (1 : ZMod p) else 0) = 0 := by simp [hi1']
      rw [hite0, mul_zero, sub_zero] at hcoeff
      simp [hi1]
      exact hcoeff
  -- r does not divide n.
  have hrn : ¬ r ∣ n := by
    intro hrn
    have hrpf : r ∈ n.primeFactors := Nat.mem_primeFactors.mpr ⟨hr, hrn, hn.ne'⟩
    have hM0 : M 0 = 0 := by
      have := hN 0 (mem_range.mpr hr.pos)
      simp at this
      exact this
    have hfilter : n.divisors.filter (· % r = 0) = n.divisors.filter (r ∣ ·) := by
      apply filter_congr; intro d hd
      rw [Nat.dvd_iff_mod_eq_zero]
    have hrS : ∀ S ∈ n.primeFactors.powerset, (r ∣ S.val.prod ↔ r ∈ S) := by
      intro S hS
      rw [mem_powerset] at hS
      constructor
      · intro h
        have h' : r ∣ ∏ i ∈ S, i := by simpa using h
        have := ((Nat.prime_iff.mp hr).dvd_finsetProd_iff (g := fun q => q)).mp h'
        obtain ⟨q, hq, hrq⟩ := this
        have hqp : q.Prime := Nat.prime_of_mem_primeFactors (hS hq)
        have : r = q := (Nat.prime_dvd_prime_iff_eq hr hqp).mp hrq
        rw [this]; exact hq
      · intro h
        simpa using dvd_prod_of_mem (fun q => q) h
    have hM0' : (n.divisors.filter (r ∣ ·)).card = 2 ^ (n.primeFactors.card - 1) := by
      have hbij : (n.divisors.filter (r ∣ ·)).card =
          (n.primeFactors.powerset.filter (fun S => r ∈ S)).card := by
        have h1 := Nat.sum_divisors_filter_squarefree hn.ne'
          (f := fun d => if r ∣ d then (1 : ℕ) else 0)
        rw [Nat.divisors_filter_squarefree_of_squarefree hs] at h1
        have hpf : (UniqueFactorizationMonoid.normalizedFactors n).toFinset = n.primeFactors := by
          rw [Nat.factors_eq, Nat.primeFactors]
          rfl
        rw [hpf] at h1
        have hL : ∑ d ∈ n.divisors, (if r ∣ d then (1 : ℕ) else 0) =
            (n.divisors.filter (r ∣ ·)).card := by
          rw [← sum_filter]
          simp
        have hR : ∑ S ∈ n.primeFactors.powerset,
            (if r ∣ S.val.prod then (1 : ℕ) else 0) =
            (n.primeFactors.powerset.filter (fun S => r ∈ S)).card := by
          have hfeq : n.primeFactors.powerset.filter (fun S => r ∣ S.val.prod) =
              n.primeFactors.powerset.filter (fun S => r ∈ S) := by
            apply filter_congr; intro S hS
            exact hrS S hS
          rw [← sum_filter, hfeq]
          simp
        rw [hL, hR] at h1
        exact h1
      rw [hbij, card_subsets_containing n.primeFactors r hrpf]
    have hM0'' : M 0 = (2 ^ (n.primeFactors.card - 1) : ZMod p) := by
      simp only [M]
      rw [hfilter, hM0']
      simp [Nat.cast_pow]
    rw [hM0''] at hM0
    exact pow_ne_zero _ (two_ne_zero_zmod p hp2) hM0
  -- Master congruence: sum over divisors of any residue-function.
  have hmaster : ∀ c : ZMod r → ZMod p, ∑ d ∈ n.divisors, c (d : ZMod r) =
      (2 ^ n.primeFactors.card : ZMod p) * c 1 := by
    intro c
    have hgroup' : ∑ d ∈ n.divisors, c (d : ZMod r) = ∑ j ∈ range r, M j * c (j : ZMod r) := by
      have hfib : ∑ d ∈ n.divisors, c (d : ZMod r) =
          ∑ j ∈ range r, ∑ d ∈ n.divisors.filter (· % r = j), c (d : ZMod r) := by
        rw [← Finset.sum_fiberwise_of_maps_to
          (fun d hd => mem_range.mpr (Nat.mod_lt _ hr.pos))]
      rw [hfib]
      apply sum_congr rfl; intro j hj
      have hconst : ∑ d ∈ n.divisors.filter (· % r = j), c (d : ZMod r) =
          ∑ d ∈ n.divisors.filter (· % r = j), c (j : ZMod r) := by
        apply sum_congr rfl; intro d hd
        rw [mem_filter] at hd
        have : (d : ZMod r) = (j : ZMod r) := by
          rw [ZMod.natCast_eq_natCast_iff, Nat.ModEq]
          rw [hd.2, Nat.mod_eq_of_lt (mem_range.mp hj)]
        rw [this]
      rw [hconst, sum_const, nsmul_eq_mul]
    rw [hgroup']
    have h1 : ∑ j ∈ range r, M j * c (j : ZMod r) =
        ∑ j ∈ range r, (if j = 1 then k else 0) * c (j : ZMod r) := by
      apply sum_congr rfl; intro j hj; rw [hN j hj]
    rw [h1]
    have h2 : ∑ j ∈ range r, (if j = 1 then k else 0) * c (j : ZMod r) =
        ∑ j ∈ range r, (if j = 1 then k * c (j : ZMod r) else 0) := by
      apply sum_congr rfl; intro j _; split_ifs <;> simp
    rw [h2, Finset.sum_ite_eq']
    simp [mem_range.mpr hr3, k, hcard]
  -- Descent: every prime factor of n is 1 mod r.
  have hKdef : r - 1 = 2 ^ (2 ^ m) := by rw [hf]; omega
  have hfinal : ∀ q ∈ n.primeFactors, (q : ZMod r) = 1 := by
    have hP : ∀ j, j ≤ 2 ^ m → ∀ q ∈ n.primeFactors,
        (q : ZMod r) ^ (2 ^ (2 ^ m - j)) = 1 := by
      intro j
      induction j with
      | zero =>
        intro hj q hq
        have heq : 2 ^ (2 ^ m - 0) = r - 1 := by rw [hKdef]; simp
        rw [heq]
        apply ZMod.pow_card_sub_one_eq_one
        intro hq0
        have hrq : r ∣ q := (ZMod.natCast_eq_zero_iff q r).mp hq0
        exact hrn (dvd_trans hrq (Nat.dvd_of_mem_primeFactors hq))
      | succ j ih =>
        intro hj
        have hj' : j ≤ 2 ^ m := by omega
        have hprev := ih hj'
        have heq : 2 ^ (2 ^ m - j) = 2 * 2 ^ (2 ^ m - (j + 1)) := by
          have hexp : 2 ^ m - j = (2 ^ m - (j + 1)) + 1 := by omega
          rw [hexp, pow_succ]; ring
        have hqpm : ∀ q ∈ n.primeFactors,
            (q : ZMod r) ^ (2 ^ (2 ^ m - (j + 1))) = 1 ∨
            (q : ZMod r) ^ (2 ^ (2 ^ m - (j + 1))) = -1 := by
          intro q hq
          have hsqr : ((q : ZMod r) ^ (2 ^ (2 ^ m - (j + 1)))) ^ 2 = 1 := by
            rw [← pow_mul]
            have heq' : 2 ^ (2 ^ m - (j + 1)) * 2 = 2 ^ (2 ^ m - j) := by
              rw [mul_comm, ← heq]
            rw [heq']
            exact hprev q hq
          exact sq_eq_one_iff.mp hsqr
        have he : 0 < 2 ^ (2 ^ m - (j + 1)) := pow_pos (by norm_num) _
        exact descent_step n r p (2 ^ (2 ^ m - (j + 1))) hp2 hr3' hs hn hmaster he hqpm
    have h := hP (2 ^ m) (by omega)
    intro q hq
    have := h q hq
    simpa using this
  -- Conclude for every divisor.
  intro d hd
  have hds : Squarefree d := hs.squarefree_of_dvd (Nat.dvd_of_mem_divisors hd)
  have hprod : ∏ q ∈ d.primeFactors, q = d := Nat.prod_primeFactors_of_squarefree hds
  have hmod : ∀ q ∈ d.primeFactors, Nat.ModEq r q 1 := by
    intro q hq
    have hqn : q ∈ n.primeFactors := by
      apply Nat.mem_primeFactors.mpr
      exact ⟨Nat.prime_of_mem_primeFactors hq,
        dvd_trans (Nat.dvd_of_mem_primeFactors hq) (Nat.dvd_of_mem_divisors hd), hn.ne'⟩
    have hq1 : (q : ZMod r) = 1 := hfinal q hqn
    rw [← ZMod.natCast_eq_natCast_iff]
    exact_mod_cast hq1
  rw [← hprod]
  exact prod_modEq_one d.primeFactors r hmod

#print axioms problem5
